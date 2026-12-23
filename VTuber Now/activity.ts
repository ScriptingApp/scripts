import {fetch} from "scripting"
import {dex} from "./dexClient"
import {channelOK,videoOK} from "./videoModel"
import {getOrg} from "./org"
import type {Row} from "./archive"

export const dayMs=86400000
export type Session={id:string,channel:string,start:number,seconds:number,title:string}
export type History={at:number,events:Session[],complete:boolean}
export type AudienceDay={date:string,peak:number,avg:number}
export function sessions(rows:Row[],since:number,end:number){
  const events=new Map<string,Session>()
  for(const r of rows){
    if(!r)continue
    const start=Date.parse(r.start_actual||r.live_info?.start_actual||"")
    const channel=r.channel?.id
    if(r.type!=="stream"||r.status!=="past"||!channelOK(channel)||!videoOK(r.id)||!Number.isFinite(start)||start<since||start>end)continue
    const seconds=Number(r.duration)
    events.set(r.id,{channel,id:r.id,title:r.title,start,seconds:Number.isSafeInteger(seconds)&&seconds>0?seconds:0})
  }
  return [...events.values()].sort((a,b)=>b.start-a.start)
}
export function aggregate(events:Session[],days:number,end=Date.now()){
  const map=new Map<string,{count:number,seconds:number,missing:number,last:Session}>()
  for(const v of events){
    if(v.start<end-days*dayMs||v.start>end)continue
    const s=map.get(v.channel)||{count:0,seconds:0,missing:0,last:v}
    s.count++;s.seconds+=v.seconds
    if(!v.seconds)s.missing++
    if(s.last.start<v.start)s.last=v
    map.set(v.channel,s)
  }
  return [...map.values()]
}
type Progress=(h:History)=>void
type Job={promise:Promise<History>,listeners:Set<Progress>,keep:boolean,watchers:number,latest?:History}
const jobs=new Map<string,Job>()
const memory=new Map<string,History>()
const cacheKey=(org:string,days:number,id:string)=>"vt_activity_v1_"+(id||org)+"_"+days
function read(key:string){
  const h=memory.get(key)??Storage.get<History>(key)
  if(!h||!Array.isArray(h.events)||!Number.isFinite(h.at)||h.at>Date.now())return
  if(memory.size<16)memory.set(key,h)
  return h
}
function fresh(h?:History|null){return h&&Date.now()-h.at<(h.complete?1800000:300000)}
export function cachedActivity(org:string,days:number,id=""){
  const exact=read(cacheKey(org,days,id))
  if(days!==7||fresh(exact)&&exact?.complete)return exact
  const month=read(cacheKey(org,30,id))
  if(!month?.complete||exact&&exact.at>=month.at)return exact
  return {...month,events:month.events.filter(e=>e.start>=month.at-7*dayMs)}
}
export function watchActivity(org:string,days:number,update:Progress,failed:()=>void){
  const key=cacheKey(org,days,"")
  const cached=cachedActivity(org,days)
  if(cached)update(cached)
  let active=true
  const promise=activity(org,days,"",true)
  const job=jobs.get(key)
  if(job){
    job.watchers++
    if(!cached?.complete){
      job.listeners.add(update)
      if(job.latest)update(job.latest)
    }
    promise.then(h=>{if(active)update(h)},()=>{if(active)failed()})
  }
  return ()=>{active=false;if(job){job.watchers--;job.listeners.delete(update)}}
}
export function activity(org:string,days:number,id="",watchOnly=false){
  const key=cacheKey(org,days,id)
  const current=jobs.get(key)
  if(current){if(!watchOnly)current.keep=true;return current.promise}
  const old=cachedActivity(org,days,id)
  if(old&&fresh(old))return Promise.resolve(old)
  const job:Job={listeners:new Set(),keep:!watchOnly,watchers:0,promise:run().finally(()=>jobs.delete(key))}
  jobs.set(key,job)
  return job.promise
  async function run(){
    const at=Date.now(),since=at-days*dayMs,rows:Row[]=[]
    const path="videos?type=stream&status=past&include=live_info&sort=available_at&order=desc&limit=50&paginated=true&"+
      (id?"channel_id="+id:"org="+encodeURIComponent(org))+"&from="+encodeURIComponent(new Date(since).toISOString())+"&to="+encodeURIComponent(new Date(at).toISOString())
    let complete=false,prior="",lastPaint=0
    const partial=new Map<string,Session>()
    for(let n=0;n<(id?6:80);n++){
      if(!id&&org!==getOrg())return old||{at,events:[],complete:false}
      try{
        const res=await dex<Row[]|{items:Row[],total:number}>(path+"&offset="+rows.length)
        if(!id&&((!job.keep&&!job.watchers)||org!==getOrg()))return old||{at,events:[],complete:false}
        const list=Array.isArray(res)?res:res.items
        if(!Array.isArray(list)||list.some(r=>!r||typeof r.id!=="string"))throw Error()
        if(list.length&&list[0].id===prior)break
        prior=list[0]?.id
        rows.push(...list)
        const total=Array.isArray(res)||res.total==null?NaN:Number(res.total)
        const counted=Number.isSafeInteger(total)&&total>=rows.length
        if(!list.length){complete=!counted||rows.length===total;break}
        if(counted&&rows.length===total){complete=true;break}
        if(Date.parse(list[list.length-1].available_at||"")<since)break
        // Render a lower bound after page one, then coalesce updates.
        if(job.listeners.size)for(const item of sessions(list,since,at))partial.set(item.id,item)
        if(partial.size&&job.listeners.size&&Date.now()-lastPaint>=1200){
          lastPaint=Date.now()
          job.latest={at,events:[...partial.values()],complete:false}
          for(const notify of job.listeners)notify(job.latest)
        }
      }catch{
        if(old&&old.complete)return old
        if(!rows.length)throw Error("无法读取回放")
        break
      }
    }
    if(!complete&&old?.complete)return old
    const events=sessions(rows,since,at).filter(v=>!id||v.channel===id)
    const data={at,events,complete}
    if(complete||events.length){
      if(memory.size>=16)memory.delete(memory.keys().next().value!)
      memory.set(key,data)
      try{Storage.set(key,data)}catch{}
    }
    return data
  }
}
export function audienceDays(html:string,id:string){
  if(!channelOK(id)||!html.includes("/channel/"+id+"/live"))return []
  const result=new Map<string,AudienceDay>()
  for(const row of html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)||[]){
    const cell=(key:string)=>row.match(new RegExp('<td[^>]*class="'+key+'"[^>]*>([\\s\\S]*?)</td>'))?.[1].replace(/<[^>]*>|,|\s/g,"")||""
    const m=cell("period").match(/^(\d\d)\/(\d\d)\/(\d{4})$/),a=cell("peak"),b=cell("avg")
    if(!m||!/^\d+$/.test(a)||!/^\d+$/.test(b)||+a<+b)continue
    const date=m[3]+"-"+m[2]+"-"+m[1]
    result.set(date,{date,peak:+a,avg:+b})
  }
  return [...result.values()].sort((a,b)=>b.date.localeCompare(a.date))
}
export async function audience(id:string){
  const key="vt_ccv_"+id,old=Storage.get<{at:number,rows:AudienceDay[]}>(key)
  if(old&&Date.now()-old.at<12*3600000)return old.rows
  try{
    const res=await fetch("https://playboard.co/en/channel/"+id+"/live",{timeout:8})
    if(res.ok){
      const rows=audienceDays(await res.text(),id)
      if(rows.length){Storage.set(key,{at:Date.now(),rows});return rows}
    }
  }catch{}
  return old?.rows||[]
}
