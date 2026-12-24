import {record} from "./channelHistory"
import {orgKey,getOrg} from "./org"
import {dex,dexKey} from "./dexClient"
import {channelOK} from "./videoModel"

export type Channel={id:string,name:string,english_name?:string,photo?:string,group?:string,twitter?:string,twitch?:string,view_count?:number,subscriber_count?:number,inactive?:boolean,clip_count?:number,video_count?:number}
let revision=0
let owner="",key=""
let catalog:Channel[]|undefined
let inflight:Promise<Channel[]>|undefined
export function directory(){
  if(owner!==getOrg()){owner=getOrg();key=orgKey("holodex_channels_v2");catalog=undefined;inflight=undefined}
  if(!catalog){
    const saved=Storage.get<Channel[]>(key)
    catalog=Array.isArray(saved)?saved.filter(c=>c&&channelOK(c.id)&&typeof c.name==="string"):[]
  }
  return catalog
}
export async function refreshChannels(force=false){
  const old=directory(),org=getOrg()
  if(!dexKey()||!force&&old.length&&Date.now()-(Storage.get<number>(key+"_at")||0)<86400000)return old
  if(inflight)return inflight
  const ticket=++revision
  const request=(async()=>{
    const channels=new Map<string,Channel>()
    for(let offset=0;offset<2000;offset+=100){
      const rows=await dex<Channel[]>("channels?type=vtuber&org="+encodeURIComponent(org)+"&sort=suborg&limit=100&offset="+offset)
      if(org!==getOrg()||owner!==org||ticket!==revision)return old
      if(!Array.isArray(rows))throw Error("频道数据格式错误")
      const before=channels.size
      for(const c of rows){
        if(!c||typeof c.name!=="string"||!c.name||!channelOK(c.id))continue
        const {id,name,english_name,photo,group,twitter,twitch,view_count,subscriber_count,inactive,clip_count,video_count}=c
        channels.set(id,{id,name,english_name,photo,group,twitter,twitch,view_count,subscriber_count,inactive,clip_count,video_count})
      }
      if(rows.length===100&&channels.size===before)throw Error("频道分页未推进")
      if(rows.length<100)break
    }
    if(!channels.size)return old
    catalog=[...channels.values()]
    record(catalog)
    try{if(Storage.set(key,catalog)!==false)Storage.set(key+"_at",Date.now())}catch{}
    return catalog
  })()
  inflight=request
  try{return await request}finally{if(inflight===request)inflight=undefined}
}
const canon=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[\s.・_-]/g,"")
export function findChannel(name:string,list=directory()){
  const id=list.find(c=>c.id===name)
  if(id)return id
  const exact=list.filter(c=>c.name===name||c.english_name===name)
  if(exact.length)return exact.length===1?exact[0]:undefined
  const key=canon(name)
  if(!key)return
  const normalized=list.filter(c=>canon(c.name)===key||canon(c.english_name||"")===key)
  if(normalized.length)return normalized.length===1?normalized[0]:undefined
  if(key.length<3)return
  const match=list.filter(c=>canon(c.name).includes(key)||c.english_name?.toLowerCase().split(/\s+/).includes(key))
  return match.length===1?match[0]:undefined
}
export function preferred(c:Channel,prior:string[]){
  const linked=prior.find(s=>s===c.name||s===c.english_name||s.length>=3&&canon(c.name).includes(canon(s))&&findChannel(s)?.id===c.id)
  return linked||c.name
}

export function channelID(value?:string){
  if(!value)return
  if(/^UC[\w-]{22}$/.test(value))return value
  return value.match(/^https:\/\/(?:www\.)?youtube\.com\/channel\/(UC[\w-]{22})(?:[/?#]|$)/)?.[1]
}
