import {Picture} from "./picture"
import {fetch,GeometryReader,Image,RoundedRectangle,useEffect,useState} from "scripting"

const policy={key:"channel_art_v1",limit:64,fresh:86400000,retry:1800000,ratio:3.6}
type Entry={id:string,url:string,until:number}
const valid=(id:string)=>/^UC[\w-]{22}$/.test(id)
const trusted=(url:string)=>/^https:\/\/yt3\.(googleusercontent\.com|ggpht\.com)\/[\w.,=-]+$/.test(url)
const pending=new Map<string,Promise<string>>()
let cache:Map<string,Entry>|undefined
function entries(){
  if(!cache){
    cache=new Map()
    try{
      for(const e of Storage.get<Entry[]>(policy.key)||[]){
        if(e&&valid(e.id)&&(!e.url||trusted(e.url)))cache.set(e.id,e)
      }
    }catch{}
  }
  return cache
}

// Read only the channel header. Never pick an image from recommended videos.
export function channelArt(html:string,id:string){
  if(!valid(id))return ""
  const marker="channelMetadataRenderer"
  const index=html.lastIndexOf(marker)
  if(index<0)return ""
  let header=html.slice(Math.max(0,index-48000),index+24000)
  if(!header.includes('"channelMetadataRenderer":')){
    header=header.replace(/\\x([\da-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)))
  }
  const meta=header.lastIndexOf('"channelMetadataRenderer":')
  if(meta<0||header.slice(meta).match(/"externalId":"([^"]+)"/)?.[1]!==id)return ""
  const page=header.lastIndexOf('"pageHeaderViewModel":',meta)
  if(page<0)return ""
  const sources=header.slice(page,meta).match(/"banner":\{"imageBannerViewModel":\{"image":\{"sources":(\[[^\]]+\])/)
  if(!sources)return ""
  try{
    const images=JSON.parse(sources[1]) as {url:string,width:number,height:number}[]
    return images.find(i=>trusted(i.url)&&i.width>=720&&i.height>0&&i.width/i.height>=3)?.url||""
  }catch{return ""}
}
async function resolve(id:string){
  const data=entries(),old=data.get(id)
  if(old&&old.until>Date.now())return old.url
  const task=pending.get(id)
  if(task)return task
  const loading=(async()=>{
    let url=old?.url||"",fresh=false
    try{
      const r=await fetch("https://www.youtube.com/channel/"+id,{timeout:8})
      if(r.ok){
        const html=await r.text()
        const next=channelArt(html,id)
        // A recognized page without artwork should clear a removed banner.
        if(next||html.includes('"externalId":"'+id+'"')&&html.includes('"pageHeaderViewModel":')&&!html.includes('"banner":')){
          url=next
          fresh=true
        }
      }
    }catch{}
    const entry={id,url,until:Date.now()+(fresh?policy.fresh:policy.retry)}
    data.delete(id)
    data.set(id,entry)
    while(data.size>policy.limit)data.delete(data.keys().next().value!)
    try{Storage.set(policy.key,Array.from(data.values()))}catch{}
    return entry.url
  })()
  pending.set(id,loading)
  try{return await loading}finally{pending.delete(id)}
}

export function ChannelArt({id=""}:{id?:string}){
  const [art,set]=useState(()=>({id,url:entries().get(id)?.url||""}))
  const [broken,fail]=useState("")
  useEffect(()=>{
    if(!valid(id))return
    let active=true
    resolve(id).then(url=>{if(active)set({id,url})})
    return ()=>{active=false}
  },[id])
  if(id!==art.id||!art.url||broken===art.url)return null
  return <RoundedRectangle cornerRadius={13} fill="clear" aspectRatio={{value:policy.ratio,contentMode:"fit"}} frame={{maxWidth:"infinity"}}
    accessibilityHidden overlay={<GeometryReader>
      {g=><Picture key={art.url} imageUrl={art.url} resizable scaleToFill frame={{width:g.size.width,height:g.size.height}}
        clipShape={{type:"rect",cornerRadius:13,style:"continuous"}} onError={()=>{
          fail(art.url)
          const entry=entries().get(id)
          if(entry?.url===art.url){
            entry.until=Math.min(entry.until,Date.now()+policy.retry)
            try{Storage.set(policy.key,Array.from(entries().values()))}catch{}
          }
        }}/>}
    </GeometryReader>}/>
}
