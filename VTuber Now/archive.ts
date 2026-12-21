import {getOrg} from "./org"
import type {Content} from "./types"
import type {Shelf} from "./media"
import type {AbortSignal} from "scripting"
import {dex} from "./dexClient"
import {duration,channelOK,videoOK} from "./videoModel"
export type ArchiveFilter={channel?:string,lang?:string,term?:string,clipper?:boolean,oldest?:boolean,total?:number}
export const batch=50
export function archiveURL(kind:Shelf,filter:ArchiveFilter={},offset=0){
  const {channel,lang="zh"}=filter
  const clip=kind==="烤肉"
  const member=channelOK(channel)&&!filter.clipper
  const route=member&&clip?"channels/"+channel+"/clips":"videos"
  const query=["limit="+batch,"offset="+offset,"sort=available_at","order="+(filter.oldest?"asc":"desc"),"status=past","include="+(clip?"sources":"live_info")]
  if(!(clip&&member)){
    query.push("org="+encodeURIComponent(getOrg()),"type="+(clip?"clip":"stream"))
    if(channelOK(channel))query.push("channel_id="+channel)
  }
  if(clip&&lang!=="all")query.push("lang="+encodeURIComponent(lang))
  if(clip&&!member)query.push("paginated=true")
  return route+"?"+query.join("&")
}
export type Row={sources?:{id?:string,channel?:{name?:string,english_name?:string,id?:string,photo?:string}}[],id:string,title:string,type:string,status:string,start_actual?:string,start_scheduled?:string,live_info?:{start_actual?:string,start_scheduled?:string},topic_id?:string,published_at?:string,available_at?:string,duration?:number,channel?:{name?:string,photo?:string,id?:string}}
type RawPage={rows:Row[],count:number,more:boolean,total?:number}
// Holodex returns a common page for replays and uploads. Reuse it across tabs
// without persisting search text or a user's search activity.
const recent=new Map<string,{at:number,page:RawPage}>()
const lifetime=5*60*1000
export async function readArchive(kind:Shelf,filter:ArchiveFilter,offset:number,signal:AbortSignal,request=dex,force=false):Promise<RawPage>{
  const key=JSON.stringify([getOrg(),kind==="烤肉"?filter.lang||"zh":"stream",filter.channel,filter.clipper,filter.term?.trim()||"",!!filter.oldest,filter.oldest?filter.total:null,offset])
  const old=recent.get(key)
  if(signal.aborted)throw Error("搜索已取消")
  if(!force&&old&&Date.now()-old.at<lifetime)return old.page
  const page=await loadArchive(kind,filter,offset,signal,request)
  if(signal.aborted)throw Error("搜索已取消")
  recent.delete(key)
  recent.set(key,{at:Date.now(),page})
  if(recent.size>8)recent.delete(recent.keys().next().value!)
  return page
}
// The channel endpoint indexes translated clips by the featured performer.
// It returns newest first. For oldest first, read a window from the far end.
async function memberClips(filter:ArchiveFilter,offset:number,signal:AbortSignal,request:typeof dex):Promise<RawPage>{
  const {channel,lang="zh",oldest}=filter
  const get=async(start:number,size:number)=>{
    const path="channels/"+channel+"/clips?paginated=true&include=sources&limit="+size+"&offset="+start+(lang==="all"?"":"&lang="+encodeURIComponent(lang))
    const res=await request<Row[]|{items:Row[],total:number}>(path,{signal,timeout:15})
    const rows=Array.isArray(res)?res:res.items
    if(!Array.isArray(rows))throw Error("未收到切片列表")
    const n=Array.isArray(res)?NaN:Number(res.total)
    return {rows,total:Number.isSafeInteger(n)&&n>=start+rows.length?n:undefined}
  }
  let total=offset?filter.total:undefined
  if(oldest&&total===undefined)total=(await get(0,1)).total
  if(signal.aborted)throw Error("搜索已取消")
  if(oldest&&total===undefined){
    // Some servers return arrays even with paginated=true.
    const body={target:["clip"],vch:[channel],...(lang==="all"?{}:{lang:[lang]}),sort:"oldest",offset,limit:batch}
    const res=await request<Row[]|{items:Row[]}>("search/videoSearch",{body,signal,timeout:18})
    const rows=Array.isArray(res)?res:res.items
    if(!Array.isArray(rows))throw Error("未收到切片列表")
    return {rows,count:rows.length,more:rows.length>0}
  }
  const size=oldest?Math.min(batch,total!-offset):batch
  if(size<=0)return {rows:[],count:0,more:false,total}
  const start=oldest?total!-offset-size:offset
  const result=await get(start,size)
  const rows=result.rows.slice()
  // With a short server page, fill the end of the window before moving
  // backwards. Otherwise the oldest records would never be requested.
  while(oldest&&rows.length&&rows.length<size){
    if(signal.aborted)throw Error("搜索已取消")
    const tail=await get(start+rows.length,size-rows.length)
    if(!tail.rows.length)break
    rows.push(...tail.rows)
  }
  total=oldest?total:result.total
  const count=rows.length
  return {rows,count,total,more:count>0&&(total===undefined||offset+count<total)}
}
export function sortClips(items:Content[],oldest=false){
  return items.sort((a,b)=>{
    const x=a.publishedTime,y=b.publishedTime
    if(!x||!y)return Number(!!y)-Number(!!x)
    return oldest?x-y:y-x
  })
}
function unpack(res:Row[]|{items:Row[],total:number},offset:number,clips:boolean):RawPage{
  const rows=Array.isArray(res)?res:res.items
  if(!Array.isArray(rows))throw Error("未收到视频列表")
  const count=rows.length,n=Array.isArray(res)?NaN:Number(res.total)
  const total=Number.isSafeInteger(n)&&n>=offset+count?n:undefined
  // A short response alone does not establish the end of an uncounted feed.
  return {rows,count,more:count>0&&(total===undefined||offset+count<total),total:clips?total:undefined}
}
async function loadArchive(kind:Shelf,filter:ArchiveFilter,offset:number,signal:AbortSignal,request:typeof dex):Promise<RawPage>{
  const term=filter.term?.trim().slice(0,120)
  if(!term&&!filter.clipper&&kind==="烤肉"&&channelOK(filter.channel))return memberClips(filter,offset,signal,request)
  if(!term){
    const res=await request<Row[]|{items:Row[],total:number}>(archiveURL(kind,filter,offset),{signal})
    return unpack(res,offset,kind==="烤肉")
  }
  const {lang="zh",channel}=filter,clip=kind==="烤肉"
  const body={conditions:[{text:term}],target:[clip?"clip":"stream"],org:[getOrg()],
    ...(channelOK(channel)?{vch:[channel]}:{}),...(clip&&lang!=="all"?{lang:[lang]}:{}),
    sort:filter.oldest?"oldest":"newest",offset,limit:batch}
  // The UI only needs to know if another page may exist. Avoid counting
  // thousands of keyword matches on the server before showing the first 50.
  const res=await request<Row[]|{items:Row[],total:number}>("search/videoSearch",{body,signal,timeout:18})
  const {rows:hits,count,more,total}=unpack(res,offset,clip)
  const past=hits.filter(r=>r?.status==="past"&&videoOK(r.id))
  if(clip||!past.length)return {rows:past,count,more,total}
  if(signal.aborted)throw Error("搜索已取消")
  // Search returns streams and uploads together without start_actual.
  // Resolve one batch, keep search order and page by the original hit count.
  const ids=past.map(r=>r.id)
  const detail=await request<Row[]>("videos?include=live_info&limit="+batch+"&id="+ids.join(","),{signal,timeout:15})
  if(!Array.isArray(detail))throw Error("未收到视频资料")
  const index=new Map(detail.map(r=>[r.id,r]))
  return {rows:ids.flatMap(id=>index.has(id)?[index.get(id)!]:[]),count,more}
}
export function archiveRows(rows:Row[],kind:Shelf){
  const result:Content[]=[]
  for(const v of rows){
    if(v?.status!=="past"||!videoOK(v.id)||!v.title||!v.channel?.name)continue
    const replay=!!(v.start_actual||v.live_info?.start_actual)
    if(kind==="烤肉"?v.type!=="clip":v.type!=="stream"||replay!==(kind==="回放"))continue
    const secs=Math.floor(v.duration||0)
    const date=kind==="烤肉"?v.published_at||v.available_at:v.available_at||v.published_at
    result.push({id:v.id,title:v.title,type:v.type==="clip"?"clip":replay?"replay":"video",
      talent:v.channel.name,avatar:v.channel.photo||"",duration:secs>0?duration(secs):undefined,publishedAt:date?.slice(0,10),publishedTime:date?Date.parse(date)||undefined:undefined,
      channel:channelOK(v.channel.id)?"https://www.youtube.com/channel/"+v.channel.id:undefined,
      sourceCredits:v.type==="clip"&&Array.isArray(v.sources)?[...new Map(v.sources.flatMap(x=>{
        const c=x?.channel,name=c?.name||c?.english_name
        if(!videoOK(x?.id)||!name)return []
        const channelId=channelOK(c?.id)?c.id:undefined
        return [[channelId||x.id,{video:x.id,name,channelId,avatar:c?.photo}] as const]
      })).values()]:undefined,
      sourceNames:v.type==="clip"&&Array.isArray(v.sources)?[...new Set(v.sources.filter(x=>videoOK(x?.id)).map(x=>x.channel?.english_name||x.channel?.name||"").filter(Boolean))]:undefined,
      topic:v.topic_id,
      thumbnail:"https://i.ytimg.com/vi/"+v.id+"/mqdefault.jpg",url:"https://www.youtube.com/watch?v="+v.id})
  }
  return result
}

export type Collaboration=Content&{announcement?:boolean}
export function collabRows(rows:Row[],channel:string){
  const result:Collaboration[]=[]
  for(const row of rows){
    if(!row||!videoOK(row.id)||!row.title||row.channel?.id===channel)continue
    const announcement=row.type==="placeholder"&&row.status==="upcoming"
    if(!announcement&&(row.type!=="stream"||!["live","past","upcoming"].includes(row.status)))continue
    const date=row.start_scheduled||row.live_info?.start_scheduled||row.available_at
    const time=date?Date.parse(date):NaN
    const t=new Date(time)
    const publishedAt=Number.isFinite(time)?t.getFullYear()+"/"+(t.getMonth()+1)+"/"+t.getDate()+" "+String(t.getHours()).padStart(2,"0")+":"+String(t.getMinutes()).padStart(2,"0"):undefined
    if(announcement){
      result.push({announcement:true,type:"upcoming",id:row.id,title:row.title,talent:row.channel?.name||"",avatar:row.channel?.photo||"",thumbnail:"",publishedAt,url:"https://holodex.net/watch/"+row.id})
      continue
    }
    const [v]=archiveRows([{...row,status:"past"}],row.start_actual||row.live_info?.start_actual?"回放":"视频")
    if(!v)continue
    if(row.status==="live"||row.status==="upcoming"){
      v.type=row.status
      v.duration=row.status==="live"?"直播中":"预告"
      v.publishedAt=publishedAt
    }
    result.push(v)
  }
  return result
}
