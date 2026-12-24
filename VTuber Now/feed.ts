import {restoreOrg,readOrg,orgKey,getOrg,isHolo} from "./org"
import {directory,preferred,refreshChannels} from "./people"
import {dexKey,dex,livePath} from "./dexClient"
import { fetch, Widget, useState, useEffect, useRef } from "scripting"
import { parseSchedule, clock, day } from "./schedule"
import { syncFollowNotifications } from "./notifications"
import { matchFollowed, memberChannel, profileFor, loadFollowed } from "./data"
import type { Stream } from "./types"

const shared={shared:true}
export function cachedStreams(){
  const rows=Storage.get<Stream[]>(orgKey("latest_streams"),shared)
  return Array.isArray(rows)?rows.filter(s=>s&&typeof s.talent==="string"&&typeof s.title==="string"&&/^[\w-]{11}$/.test(s.id)):[]
}
export function lastUpdate(){
  const at=Storage.get<number>(orgKey("holo_updated"),shared)
  return typeof at==="number"&&at>0&&at<=Date.now()?at:0
}
export const holodexKey=()=>dexKey?.()||""
const schedule="https://schedule.hololive.tv/lives/hololive"
type Video={live_viewers?:number,topic_id?:string,id:string,title:string,status:string,start_actual?:string,start_scheduled?:string,available_at?:string,channel?:{name:string,id:string,photo:string,english_name?:string}}
export async function collectLivePages(read:(offset:number)=>Promise<Video[]>){
  const unique=new Map<string,Video>()
  for(let offset=0;offset<=200;offset+=50){
    const page=await read(offset)
    if(!Array.isArray(page))throw Error('直播分页格式异常')
    const before=unique.size
    for(const v of page){
      if(!v||typeof v.id!=='string')continue
      const prior=unique.get(v.id)
      if(!prior||v.status==='live'||(v.status==='upcoming'&&prior.status!=='live'))unique.set(v.id,v)
    }
    if(page.length&&unique.size===before&&page.length===50)throw Error('直播分页未推进')
    if(page.length<50)break
  }
  return [...unique.values()]
}
let retryDexAt=0
async function download(force:boolean,widget=false):Promise<Stream[]> {
  const org=getOrg(),key=holodexKey()
  if(key&&(!isHolo()||force||Date.now()>=retryDexAt)) try {
    const channels=directory()
    const candidates=[...loadFollowed(),...Object.keys(Storage.get<Record<string,string>>(orgKey("holo_images"))||{})]
    const path=livePath()
    const videos=await collectLivePages(offset=>{
      if(org!==getOrg())throw Error('团体已切换')
      return dex<Video[]>(offset?path+'&offset='+offset:path,{timeout:widget?4:offset?5:8})
    })
    if(org!==getOrg())throw Error("团体已切换")
    if(!widget)void refreshChannels().catch(()=>{})
    const parsed=videos.filter(v=>["live","upcoming"].includes(v.status)&&/^[\w-]{11}$/.test(v.id)).map(v=>{
      const start=Date.parse(v.start_actual||v.start_scheduled||v.available_at||"")||Date.now()
      const c=channels.find(t=>t.id===v.channel?.id)
      const talent=c?preferred(c,candidates):v.channel?.name||org
      return {id:v.id,title:v.title,talent,start,viewers:v.live_viewers,topic:v.topic_id,aliases:[v.channel?.english_name,v.channel?.name].join(" "),day:day(start),time:clock(start),
        isLive:v.status==="live",avatar:v.channel?.photo||"",channel:v.channel?.id,
        thumbnail:"https://i.ytimg.com/vi/"+v.id+"/mqdefault.jpg",url:"https://www.youtube.com/watch?v="+v.id}
    })
    if((isHolo()||videos.length)&&!parsed.length)throw Error("Holodex empty")
    if(!widget)Storage.set(orgKey("holo_source"),"Holodex · /api/v2/live",{shared:true})
    retryDexAt=0
    return parsed
  } catch(e) {if(org!==getOrg()||!isHolo())throw e;retryDexAt=Date.now()+300000;console.warn("Holodex 不可用，切换到官方日程")}
  if(!isHolo())throw Error("请在设置中连接 Holodex")
  const res=await fetch(schedule,{timeout:widget?5:15})
  if(!res.ok) throw Error("日程请求失败 "+res.status)
  const catalog=new Map<string,string>()
  const samples=new Map<string,string>()
  const items=parseSchedule(await res.text(),Date.now(),catalog,samples)
  if(org!==getOrg())throw Error("团体已切换")
  if(widget)return items
  Storage.set(orgKey("holo_source"),key?"官方日程（Holodex 暂不可用）":"官方日程（Holodule）",{shared:true})
  const ids=Object.fromEntries(samples)
  const previous=Storage.get<Record<string,string>>(orgKey("holo_samples"))||{}
  if(JSON.stringify(ids)!==JSON.stringify(previous)){
    const history=Storage.get<Record<string,string[]>>(orgKey("holo_sample_history"))||{}
    for(const [name,id] of Object.entries(ids)){
      history[name]=[...new Set([previous[name],...(history[name]||[])])].filter(v=>v&&v!==id).slice(0,2)
    }
    Storage.set(orgKey("holo_sample_history"),history)
    Storage.set(orgKey("holo_samples"),ids)
  }
  const images=Object.fromEntries(catalog)
  if(JSON.stringify(images)!==JSON.stringify(Storage.get(orgKey("holo_images")))) Storage.set(orgKey("holo_images"),images)
  return items
}
type Meta={title?:string,channel?:string}
const pendingMeta=new Map<string,Promise<Meta>>()
type StoredMeta={at:number,info:Meta}
const metaPolicy={key:"vt_now_video_info_v1",limit:160,fresh:86400000,stale:7*86400000}
const channelLink=(url:unknown):url is string=>typeof url==="string"&&/^https:\/\/www\.youtube\.com\/(?:@|channel\/|user\/|c\/)[^/?#\s]+$/.test(url)
let recentMeta:Map<string,StoredMeta>|undefined
function metadata(){
  if(!recentMeta){
    recentMeta=new Map()
    try{
      const saved=Storage.get<[string,StoredMeta][]>(metaPolicy.key)
      if(Array.isArray(saved))for(const pair of saved.slice(-metaPolicy.limit)){
        if(!Array.isArray(pair))continue
        const [id,e]=pair,age=Date.now()-e?.at
        if(/^[\w-]{11}$/.test(id)&&age>=0&&age<metaPolicy.stale&&channelLink(e?.info?.channel)&&
          typeof e.info.title==="string"&&e.info.title)recentMeta.set(id,e)
      }
    }catch{}
  }
  return recentMeta
}
let savingMeta=false
function storeMeta(id:string,info:Meta){
  const entries=metadata()
  entries.delete(id);entries.set(id,{at:Date.now(),info})
  if(entries.size>metaPolicy.limit)entries.delete(entries.keys().next().value!)
  if(savingMeta)return
  savingMeta=true
  setTimeout(()=>{
    savingMeta=false
    try{Storage.set(metaPolicy.key,[...entries])}catch{}
  },250)
}
export function videoInfo(id:string):Promise<Meta>{
  if(!/^[\w-]{11}$/.test(id))return Promise.resolve({})
  const hit=metadata().get(id)
  if(hit&&Date.now()-hit.at<metaPolicy.fresh)return Promise.resolve(hit.info)
  const fallback=hit&&Date.now()-hit.at<metaPolicy.stale?hit.info:{}
  const pending=pendingMeta.get(id)
  if(pending)return pending
  const read=async()=>{
    const r=await fetch("https://www.youtube.com/oembed?format=json&url="+encodeURIComponent("https://www.youtube.com/watch?v="+id),{timeout:5})
    if(!r.ok)return fallback
    const m=await r.json() as {title:string,author_url:string}
    const channel=channelLink(m.author_url)?m.author_url:undefined
    if(typeof m.title!=="string"||!m.title)return fallback
    const info={title:m.title.slice(0,350),channel}
    if(channel)storeMeta(id,info)
    return info
  }
  const request=read().catch(()=>fallback).finally(()=>pendingMeta.delete(id))
  pendingMeta.set(id,request)
  return request
}
export async function channelURL(s:Stream) {
  if (!s.channel) {
    const known=memberChannel?.(s.talent)
    if(known)return "https://www.youtube.com/channel/"+known.id
    const info=await videoInfo(s.id)
    if(info.channel)return info.channel
  }
  if(s.channel?.startsWith("https://www.youtube.com/")) return s.channel
  if(s.channel && /^UC[\w-]+$/.test(s.channel)) return "https://www.youtube.com/channel/"+s.channel
  const profile=profileFor(s.talent)
  return !profile.youtube||profile.youtube.endsWith("/@hololive") ? "https://www.youtube.com/results?search_query="+encodeURIComponent(s.talent+" "+getOrg()) : profile.youtube
}
export function ranked(items:Stream[],names=loadFollowed()) {
  const followed=new Set(names),seen=new Map<string,Stream>()
  for(const item of matchFollowed(items,names)){
    const prior=seen.get(item.id)
    if(!prior||(!prior.isLive&&item.isLive))seen.set(item.id,item)
  }
  return [...seen.values()].sort((a,b)=>Number(followed.has(b.talent))-Number(followed.has(a.talent))
    ||Number(b.isLive)-Number(a.isLive)
    ||Number(!!b.start)-Number(!!a.start)
    ||(a.isLive?-1:1)*((a.start||0)-(b.start||0)))
}
const tasks=new Map<string,Promise<Stream[]>>()
const subscribers=new Set<(items:Stream[])=>void>()
let generation=0
async function enrich(items:Stream[],stamp:number,token:number){
  const owner=getOrg()
  const queue=ranked(items).filter(s=>!s.title).slice(0,8)
  if(!queue.length)return
  const details=new Map<string,Meta>()
  const snapshot=()=>items.map(s=>{
    const info=details.get(s.id)
    return info?{...s,title:s.title||info.title||"",channel:s.channel||info.channel}:s
  })
  let shown=0
  const preview=setTimeout(()=>{
    if(owner===getOrg()&&details.size&&generation===token&&lastUpdate()===stamp){
      shown=details.size
      const partial=snapshot()
      for(const update of subscribers)update(partial)
    }
  },650)
  async function worker(){
    while(queue.length&&token===generation&&subscribers.size){
      const s=queue.shift()!
      const info=await videoInfo(s.id)
      if(info.title||info.channel)details.set(s.id,info)
    }
  }
  await Promise.all([worker(),worker()])
  clearTimeout(preview)
  if(owner!==getOrg()||!details.size||token!==generation||lastUpdate()!==stamp)return
  const complete=snapshot()
  Storage.set(orgKey("latest_streams"),complete,shared)
  if(shown!==details.size)for(const update of subscribers)update(complete)
  try{Widget.reloadAll()}catch{}
}
async function refresh(force:boolean) {
  if(!force && Date.now()-lastUpdate()<55000){
    const saved=cachedStreams()
    if(saved.length||!isHolo()&&Array.isArray(Storage.get(orgKey("latest_streams"),shared)))return saved
  }
  const org=getOrg(),items=await download(force)
  if(org!==getOrg())throw Error("团体已切换")
  const old=cachedStreams()
  const byID=new Map(old.map(s=>[s.id,s]))
  for(const s of items) {
    const prev=byID.get(s.id)
    const cached=!s.title?metadata().get(s.id):undefined
    const info=cached&&Date.now()-cached.at<metaPolicy.fresh?cached.info:undefined
    s.title ||= info?.title||prev?.title||""
    s.channel ||= info?.channel||prev?.channel
  }
  const changed=!old.length||JSON.stringify(old)!==JSON.stringify(items)
  const stamp=Date.now(),token=++generation
  // Never tell widgets a previous live list is fresh when the new write failed.
  try{
    if(changed&&Storage.set(orgKey("latest_streams"),items,shared)===false)return items
    if(Storage.set(orgKey("holo_updated"),stamp,shared)===false)return items
  }catch{return items}
  // Release the first frame before requesting optional titles.
  setTimeout(()=>{
    if(org!==getOrg()||token!==generation)return
    if(changed)try{Widget.reloadAll()}catch{}
    void enrich(items,stamp,token).catch(()=>console.warn("标题补全暂不可用"))
  },0)
  return items
}
// A WidgetKit timeline run has no mounted view or foreground polling loop.
// Do not invalidate the timeline from inside its own refresh.
export async function updateWidgetFeed(){
  const owner=getOrg(),stamp=lastUpdate()
  if(Date.now()-stamp<5*60000)return
  const fresh=await download(false,true)
  if(owner!==readOrg()||lastUpdate()!==stamp)return
  const old=new Map(cachedStreams().map(s=>[s.id,s]))
  for(const s of fresh){
    s.title ||= old.get(s.id)?.title||""
    s.channel ||= old.get(s.id)?.channel
  }
  if(Storage.set(orgKey("latest_streams"),fresh,shared)!==false)
    Storage.set(orgKey("holo_updated"),Date.now(),shared)
  if(!Device.isMac&&Storage.get("holo_alerts",shared)!=null)await syncFollowNotifications(fresh,true)
}
export function useFeed(monitor=false) {
  const [items,setItems]=useState(()=>cachedStreams())
  const [loading,setLoading]=useState(()=>!lastUpdate())
  const [error,setError]=useState("")
  const [updated,setUpdated]=useState(()=>lastUpdate())
  const busy=useRef(false)
  const mounted=useRef(false)
  async function reload(force=true){
    if(busy.current) return
    if(monitor&&readOrg()!==getOrg()){
      restoreOrg()
      setItems(cachedStreams());setUpdated(lastUpdate())
    }
    busy.current=true
    if(force||!lastUpdate())setLoading(true)
    try{
      const org=getOrg(),task=tasks.get(org)||refresh(force).finally(()=>tasks.delete(org))
      tasks.set(org,task)
      const fresh=await task
      if(!mounted.current||org!==getOrg())return
      setItems(fresh)
      setUpdated(lastUpdate())
      setError("")
      if(monitor||!Device.isMac) await syncFollowNotifications(fresh,true,monitor)
    } catch(e) {
      if(mounted.current){
        setError(String(e))
        const saved=cachedStreams()
        if(!Device.isMac&&saved.length)await syncFollowNotifications(saved)
      }
    }
    finally {busy.current=false;if(mounted.current)setLoading(false)}
  }
  useEffect(()=>{
    mounted.current=true
    subscribers.add(setItems)
    void reload(false)
    function tick(){
      if(!mounted.current)return
      void reload(false)
      timer=setTimeout(tick,60000)
    }
    let timer=setTimeout(tick,60000)
    return ()=>{mounted.current=false;subscribers.delete(setItems);clearTimeout(timer)}
  },[])
  return {items,loading,error,updated,reload}
}
