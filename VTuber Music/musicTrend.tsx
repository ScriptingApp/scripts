import {memberColor} from "./oshi"
import {getOrg} from "./org"
import {fetch,useState,useEffect} from "scripting"
import {Trend,today,day,type Point} from "./trend"
import {artistKey,audience,statsSite,type Audience} from "./charts"

const base="https://vtuber.lunaety.com/v/"
const jobs=new Map<string,Promise<string>>()
function text(url:string){
  const old=jobs.get(url)
  if(old)return old
  const job=fetch(url,{timeout:12}).then(r=>{
    if(!r.ok)throw Error("来源暂不可用")
    return r.text()
  }).finally(()=>jobs.delete(url))
  jobs.set(url,job)
  return job
}

type Listeners={at:number,items:Record<string,Audience>,series:Record<string,Point[]>}
const listenerKey="hm_listener_history_v1"
let stored:Listeners|undefined
let loading:Promise<Listeners>|undefined
export function cachedAudience(){
  return stored??=Storage.get<Listeners>(listenerKey)??undefined
}
export function parseAudience(raw:string){
  const items=audience(raw),series:Record<string,Point[]>={}
  for(const row of JSON.parse(raw)){
    if(!row?.name||!row.stats||items[artistKey(row.name)]?.id!==row.id)continue
    const points:Point[]=[]
    for(const date of Object.keys(row.stats).sort()){
      const value=row.stats[date]?.monthlyListeners,d=Date.parse(date)/day
      if(/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isInteger(d)&&d<=today()&&Number.isSafeInteger(value)&&value>=0)points.push([d,value])
    }
    series[row.id]=points
  }
  return {at:Date.now(),items,series}
}
export function listeners(){
  const cache=cachedAudience()
  if(cache&&Date.now()-cache.at<day)return Promise.resolve(cache)
  return loading??=text(statsSite+"stats.json").then(raw=>{
    const data=parseAudience(raw)
    stored=data
    try{Storage.set(listenerKey,data)}catch{}
    return data
  }).finally(()=>loading=undefined)
}
type Directory={at:number,list:[string,string][]}
let directory:Directory|undefined
export async function originalIndex(){
  directory??=Storage.get<Directory>("music_chart_log_names")??undefined
  if(!directory||Date.now()-directory.at>7*day){
    const page=await text(base)
    const list:[string,string][]=[]
    for(const match of page.matchAll(/href="\/v\/([a-z0-9-]+)\/">([^<]+)<\/a>/g))list.push([match[1],match[2].replace(/&amp;/g,"&")])
    if(!list.length)throw Error("目录不可用")
    directory={list,at:Date.now()}
    try{Storage.set("music_chart_log_names",directory)}catch{}
  }
  return directory.list
}
export function uniqueArtist(list:Directory["list"],names:string[]){
  const keys=names.filter(Boolean).flatMap(name=>{
    const clean=name.replace(/【[^】]*】/g,"").trim()
    return [name,clean,...clean.split(/\s+[／/]\s+/)].map(artistKey).filter(Boolean)
  })
  const matches=list.filter(([slug,name])=>keys.includes(artistKey(name))||keys.includes(artistKey(slug))||keys.includes(artistKey(slug.split("-").reverse().join(""))))
  const unique=[...new Set(matches.map(m=>m[0]))]
  return unique.length===1?unique[0]:undefined
}
// Count only explicitly classified original videos, once per video across all pages.
export function collect(page:string,profile:boolean,counts:Map<string,number>){
  const values=new Map<string,number>()
  for(const m of page.replace(/\\"/g,'"').matchAll(/"id":"([\w-]{11})","initial":(\d+)/g))values.set(m[1],Number(m[2]))
  const blocks=profile?[page.match(/<section id="original"[^>]*>([\s\S]*?)<\/section>/)?.[1]||""]:page.split('data-kind="').slice(1).filter(b=>b.startsWith('original"')).map(b=>b.split('</a>')[0])
  if(!profile&&!page.includes('data-kind="'))throw Error("缺少曲目类型")
  for(const block of blocks){
    for(const m of block.matchAll(/href="\/mv\/([\w-]{11})\/"/g)){
      const v=values.get(m[1])
      if(v===undefined||!Number.isSafeInteger(v))throw Error("播放数缺失")
      counts.set(m[1],v)
    }
  }
}
export type Plays={at:number,points:Point[],count:number}
const active=new Map<string,Promise<Plays>>()
async function update(slug:string,old?:Plays){
  const url=base+slug+"/",info=await text(url),counts=new Map<string,number>()
  const path="/v/"+slug+"/songs/"
  if(info.includes('href="'+path+'"')){
    for(let i=1;i<=10;i++){
      const page=await text(url+"songs/"+(i===1?"":i+"/"))
      collect(page,false,counts)
      if(!page.includes('href="'+path+(i+1)+'/"'))break
      if(i===10)throw Error("未取完分页")
    }
  }else collect(info,true,counts)
  if(!counts.size)throw Error("暂无原创曲记录")
  const points=(old?.points||[]).filter(p=>p[0]<today())
  points.push([today(),Array.from(counts.values()).reduce((a,b)=>a+b,0)])
  const data={at:Date.now(),points,count:counts.size}
  try{Storage.set("music_original_"+slug,data)}catch{}
  return data
}
export async function originals(names:string[],show:(p:Plays)=>void){
  const slug=uniqueArtist(await originalIndex(),names)
  if(!slug)return
  const old=Storage.get<Plays>("music_original_"+slug)
  if(old){show(old);if(Date.now()-old.at<day/2)return}
  let job=active.get(slug)
  if(!job){
    job=update(slug,old||undefined).finally(()=>active.delete(slug))
    active.set(slug,job)
  }
  show(await job)
}
export function MusicTrend({name,alias,org,id=""}:{id?:string,name:string,alias:string,org?:string}){
  const [data,set]=useState(cachedAudience),[plays,save]=useState<Plays>()
  const [a,wait]=useState(true),[b,more]=useState(true)
  const holo=!org||org==="Hololive"
  useEffect(()=>{
    let alive=true
    save(undefined);more(true);wait(holo)
    if(holo)listeners().then(v=>{if(alive)set(v)}).catch(()=>{}).finally(()=>{if(alive)wait(false)})
    originals([name,alias],v=>{if(alive)save(v)}).catch(()=>{}).finally(()=>{if(alive)more(false)})
    return ()=>{alive=false}
  },[name,alias,holo])
  const match=holo&&(data?.items[artistKey(alias)]||data?.items[artistKey(name)])
  const history=match&&data?.series[match.id]||[]
  const color=memberColor(org||getOrg(),id,name,alias)
  return <Trend key={String(holo)} title="音乐趋势" series={[
    {label:"每月听众",color,source:"Spotify",points:history,pending:a&&holo},
    {label:"原创曲播放数",color,source:plays?"Chart Log · "+plays.count+" 支含合作":"Chart Log",points:plays?.points||[],pending:b}
  ].slice(holo?0:1)}/>
}
