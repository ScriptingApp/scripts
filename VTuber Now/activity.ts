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
const jobs=new Map<string,Promise<History>>()
export function activity(org:string,days:number,id=""){
  const key="vt_activity_v1_"+(id||org)+"_"+days
  const old=Storage.get<History>(key)
  if(old&&Date.now()-old.at< (old.complete?1800000:300000))return Promise.resolve(old)
  const current=jobs.get(key)
  if(current)return current
  const task=(async()=>{
    const at=Date.now(),since=at-days*dayMs,rows:Row[]=[]
    const path="videos?type=stream&status=past&include=live_info&sort=available_at&order=desc&limit=50&paginated=true&"+
      (id?"channel_id="+id:"org="+encodeURIComponent(org))+"&from="+encodeURIComponent(new Date(since).toISOString())+"&to="+encodeURIComponent(new Date(at).toISOString())
    let complete=false,prior=""
    for(let n=0;n<(id?6:80);n++){
      if(!id&&org!==getOrg())break
      try{
        const res=await dex<Row[]|{items:Row[],total:number}>(path+"&offset="+rows.length)
        const list=Array.isArray(res)?res:res.items
        if(!Array.isArray(list))throw Error()
        if(list.length&&list[0].id===prior)break
        prior=list[0]?.id
        rows.push(...list)
        if(!list.length||(!Array.isArray(res)&&rows.length>=Number(res.total))||(Array.isArray(res)&&list.length<50)){
          complete=true;break
        }
        if(Date.parse(list[list.length-1].available_at||"")<since)break
      }catch{
        if(old&&old.complete)return old
        if(!rows.length)throw Error("无法读取回放")
        break
      }
    }
    const events=sessions(rows,since,at).filter(v=>!id||v.channel===id)
    const data={at,events,complete}
    if(complete||events.length)try{Storage.set(key,data)}catch{}
    return data
  })().finally(()=>jobs.delete(key))
  jobs.set(key,task)
  return task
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
