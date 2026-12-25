import {Image,fetch,useEffect,useState,VStack,type ImageProps,type CommonViewProps} from "scripting"

// Device-local, disposable artwork only. No signed media URLs or credentials.
const limits={files:240,bytes:24*1024*1024,item:3*1024*1024,parallel:3,
  avatar:7*86400000,cover:86400000,stale:14*86400000}
const prefix="vt_music_picture_v1_"
type Entry={key:string,at:number,size:number}
const images=new Map<string,Entry>()
const pending=new Map<string,{task:Promise<UIImage|null>,listeners:Set<()=>boolean>}>()
// Retain a few decoded covers across transitions. Disk remains the fallback.
const hot=new Map<string,{image:UIImage,until:number,cost:number}>()
const memoryBudget=12*1024*1024
function retain(url:string,image:UIImage,until:number){
  const cost=image.width*image.height*(image.scale||1)**2*4
  if(!Number.isFinite(cost)||cost<=0||cost>memoryBudget||until<=Date.now())return
  hot.delete(url)
  hot.set(url,{image,until,cost})
  let used=0
  for(const entry of hot.values())used+=entry.cost
  while(used>memoryBudget||hot.size>24){
    const key=hot.keys().next().value!
    used-=hot.get(key)!.cost
    hot.delete(key)
  }
}
function recent(url:string){
  const entry=hot.get(url)
  if(!entry)return
  hot.delete(url)
  if(entry.until<=Date.now())return
  hot.set(url,entry)
  return entry.image
}
let opened=false
const missing=new Map<string,number>()
const waiting:{id:string,ready:()=>void,urgent?:boolean}[]=[]
function prioritize(id:string){
  const index=waiting.findIndex(entry=>entry.id===id)
  if(index<0||waiting[index].urgent)return
  const [entry]=waiting.splice(index,1)
  entry.urgent=true
  const first=waiting.findIndex(item=>!item.urgent)
  waiting.splice(first<0?waiting.length:first,0,entry)
}
let active=0
function cacheID(url:string){
  let a=2166136261,b=5381
  for(let i=0;i<url.length;i++){
    a=Math.imul(a^url.charCodeAt(i),16777619)
    b=Math.imul(b,33)^url.charCodeAt(i)
  }
  return (a>>>0).toString(36)+"-"+(b>>>0).toString(36)
}
function discard(key:string){try{Storage.remove(key)}catch{}}
function prune(){
  let bytes=0
  for(const e of images.values())bytes+=e.size
  for(const [id,e] of images){
    if(images.size<=limits.files&&bytes<=limits.bytes&&Date.now()-e.at<limits.stale)break
    images.delete(id);bytes-=e.size;discard(e.key)
  }
}
// The key carries the age and byte size, so startup never reads all image blobs.
function open(){
  if(opened)return
  const keys=Storage.keys().filter(k=>k.startsWith(prefix)).sort()
  for(const key of keys){
    const match=/^(\d{13})_(\d{1,7})_([a-z0-9]+-[a-z0-9]+)$/.exec(key.slice(prefix.length))
    if(!match)continue
    const [,time,size,id]=match
    if(+time>Date.now()||+size>limits.item){discard(key);continue}
    const old=images.get(id)
    if(old){images.delete(id);discard(old.key)}
    images.set(id,{at:+time,size:+size,key})
  }
  prune()
  opened=true
}
async function download(id:string,url:string,listeners:Set<()=>boolean>){
  if(active>=limits.parallel)await new Promise<void>(ready=>waiting.push({id,ready}))
  else active++
  try{
    if(![...listeners].some(alive=>alive()))return null
    const response=await fetch(url,{timeout:8})
    if(response.status===404){
      missing.set(id,Date.now()+1800000)
      if(missing.size>128)missing.delete(missing.keys().next().value!)
      return null
    }
    const format=response.headers.get("content-type")?.split(";")[0].trim().match(/^image\/(jpeg|png|webp)$/)?.[1]
    if(!response.ok||!format||Number(response.headers.get("content-length"))>limits.item)return null
    const data=await response.data()
    if(!data.length||data.length>limits.item)return null
    const image=UIImage.fromData(data)
    if(!image)return null
    const at=Date.now(),key=prefix+at+"_"+data.length+"_"+id
    try{Storage.setData(key,data)}catch{return image}
    const old=images.get(id)
    images.delete(id)
    images.set(id,{key,at,size:data.length})
    if(old&&old.key!==key)discard(old.key)
    prune()
    return image
  }finally{
    const next=waiting.shift()
    if(next)next.ready()
    else active--
  }
}
export async function picture(url:string,show:(image:UIImage)=>void,alive:()=>boolean,priority=false){
  if(!/^https:\/\/(?:i\d?\.ytimg\.com|(?:[\w-]+\.)*holodex\.net|[\w.-]+\.mzstatic\.com|i\.scdn\.co|[\w-]+\.spotifycdn\.com|yt3\.(?:ggpht\.com|googleusercontent\.com)|hololive\.hololivepro\.com|schedule\.hololive\.tv)\//i.test(url))return null
  if(!alive())return null
  const cached=recent(url)
  if(cached)return cached
  open()
  const id=cacheID(url),old=images.get(id)
  const ttl=url.includes("ytimg.com/")?limits.cover:limits.avatar
  let stale:UIImage|null=null
  if(old&&Date.now()-old.at<limits.stale){
    const data=Storage.getData(old.key)
    const decoded=data&&data.length===old.size?UIImage.fromData(data):null
    if(decoded){
      if(Date.now()-old.at<ttl){retain(url,decoded,old.at+ttl);return decoded}
      stale=decoded
      show(decoded)
    }else{discard(old.key);images.delete(id)}
  }
  if((missing.get(id)||0)>Date.now())return stale
  let job=pending.get(id)
  if(!job){
    const listeners=new Set([alive])
    job={listeners,task:download(id,url,listeners).finally(()=>pending.delete(id))}
    pending.set(id,job)
  }
  if(priority)prioritize(id)
  job.listeners.add(alive)
  const image=await job.task.catch(()=>null)
  if(image&&alive())retain(url,image,Date.now()+ttl)
  return image||stale
}
type Props=Extract<ImageProps,{imageUrl:unknown}>&CommonViewProps&{imageUrl:string,priority?:boolean}
export function Picture({imageUrl,priority,placeholder,onError,...props}:Props){
  const [hit,set]=useState<{url:string,image:UIImage|null} | undefined>(()=>{const image=recent(imageUrl);return image?{url:imageUrl,image}:undefined})
  useEffect(()=>{
    if(hit?.url===imageUrl&&hit.image&&recent(imageUrl)===hit.image)return
    let active=true
    const show=(image:UIImage|null)=>{if(active)set({url:imageUrl,image})}
    void picture(imageUrl,show,()=>active,priority).then(show,()=>show(null))
    return ()=>{active=false}
  },[imageUrl,priority])
  if(!hit||hit.url!==imageUrl)return placeholder??<VStack frame={props.frame} background="secondarySystemFill"/>
  if(hit.image)return <Image {...props} image={hit.image}/>
  return <Image {...props} imageUrl={imageUrl} placeholder={placeholder} onError={onError}/>
}
