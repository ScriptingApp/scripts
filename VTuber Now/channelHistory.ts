import {fetch} from "scripting"
type Counts={id:string,subscriber_count?:number,view_count?:number}
type Row=[number,number|null,number|null]
type Store=Record<string,Row[]>
const key="now_channel_days_v1",day=86400000
let memo:Store|undefined
function history(){
  if(!memo){
    const saved=Storage.get<Store>(key)
    memo=saved&&typeof saved==="object"&&!Array.isArray(saved)?saved:{}
    for(const id of Object.keys(memo)){
      const series=memo[id]
      if(!Array.isArray(series)){delete memo[id];continue}
      memo[id]=series.filter(r=>Array.isArray(r)&&Number.isInteger(r[0])&&r[0]<=Math.floor(Date.now()/day))
    }
  }
  return memo
}
// The history store contains all channels. Coalesce a burst of backfills,
// and only persist freshness markers after the observations are saved.
const markers=new Map<string,number>()
let writeTimer:number|undefined
let dirty=false
export function flushHistory(){
  clearTimeout(writeTimer)
  writeTimer=undefined
  if(!dirty)return
  try{
    if(!Storage.set(key,history()))return
    dirty=false
    for(const [k,at] of markers)Storage.set(k,at)
    markers.clear()
  }catch{}
}
function scheduleWrite(){
  dirty=true
  if(writeTimer===undefined)writeTimer=setTimeout(flushHistory,1200)
}
function count(v:unknown){
  const n=typeof v==="string"&&/^\d+$/.test(v)?Number(v):v
  return typeof n==="number"&&Number.isSafeInteger(n)&&n>=0?n:null
}
export function record(channels:Counts[],at=Date.now()){
  const d=Math.floor(at/day),all=history()
  let changed=false
  for(const c of channels){
    if(!/^UC[\w-]{22}$/.test(c.id))continue
    const a=count(c.subscriber_count),b=count(c.view_count)
    if(a===null&&b===null)continue
    const rows=all[c.id]??=[],prev=rows[rows.length-1]
    if(prev&&prev[0]>d)continue
    if(prev&&prev[0]===d){
      if((a??prev[1])===prev[1]&&(b??prev[2])===prev[2])continue
      rows.pop()
      rows.push([d,a??prev[1],b??prev[2]])
    }else rows.push([d,a,b])
    changed=true
  }
  if(changed)scheduleWrite()
}
export function points(id:string,k:1|2):[number,number][]{
  return (history()[id]||[]).flatMap(row=>row[k]===null?[]:[[row[0],row[k]!] as [number,number]])
}

const pending=new Map<string,Promise<boolean>>()
export function parseHistory(html:string,id:string):Row[]{
  if(!html.includes('rel="canonical" href="https://digitalcreators.jp/channel/ja/'+id+'/'))return []
  const read=(name:string):unknown[]=>{
    const match=html.match(new RegExp("var "+name+"=(\\[[^\\]\\n]{1,5000}\\])"))
    return match?JSON.parse(match[1]):[]
  }
  const dates=read("D"),subs=read("U"),views=read("V")
  if(dates.length!==subs.length||dates.length!==views.length)return []
  const rows:Row[]=[]
  for(const [i,value] of dates.entries()){
    if(typeof value!=="string"||!/^\d{4}\/\d\d\/\d\d$/.test(value))continue
    const date=value.replace(/\//g,"-"),d=Date.parse(date)/day
    if(!Number.isInteger(d)||d>Math.floor(Date.now()/day)||new Date(d*day).toISOString().slice(0,10)!==date)continue
    const a=count(subs[i]),b=count(views[i])
    if(a!==null||b!==null)rows.push([d,a,b])
  }
  return rows
}
// History and visible video rows share the same two network slots.
let available=2
const waiting:Array<()=>void>=[]
async function acquire(){
  if(available>0){available--;return}
  await new Promise<void>(resolve=>waiting.push(resolve))
}
function release(){
  const next=waiting.shift()
  if(next)next()
  else available++
}
export function backfill(id:string){
  const timestampKey="now_daily_v3_"+id
  if(!/^UC[\w-]{22}$/.test(id))return Promise.resolve(false)
  if(Date.now()-(markers.get(timestampKey)??Storage.get<number>(timestampKey)??0)<day/2)return Promise.resolve(true)
  const prev=pending.get(id)
  if(prev)return prev
  const task=(async()=>{
    await acquire()
    const res=await fetch("https://digitalcreators.jp/channel/ja/"+id+"/videos",{timeout:9})
    if(!res.ok)return false
    const html=await res.text()
    const uploads=parseUploads(html,id)
    if(uploads.length){
      rememberUploads(id,uploads)
      try{Storage.set("now_uploads_"+id,uploads)}catch{}
    }
    const rows=parseHistory(html,id)
    if(!rows.length)return false
    const all=history(),byDate=new Map(rows.map(r=>[r[0],r]))
    for(const [d,a,b] of all[id]||[]){
      const base=byDate.get(d)
      byDate.set(d,[d,a??base?.[1]??null,b??base?.[2]??null])
    }
    all[id]=Array.from(byDate.values()).sort((a,b)=>a[0]-b[0])
    markers.set(timestampKey,Date.now())
    scheduleWrite()
    return true
  })().catch(()=>false).finally(()=>{pending.delete(id);release()})
  pending.set(id,task)
  return task
}

// One channel response supplies both the daily series and the recent uploads.
export type Upload={id:string,title:string,date:string,duration:string,views:number,likes?:number,comments?:number}
export function parseUploads(html:string,channel:string):Upload[]{
  if(!/^UC[\w-]{22}$/.test(channel)||!html.includes('rel="canonical" href="https://digitalcreators.jp/channel/ja/'+channel+'/'))return []
  const table=html.split('video-list-table"')[1]?.split('</table>')[0]||""
  const list=new Map<string,Upload>()
  for(const row of table.split(/<tr\b/).slice(1)){
    const cells=Array.from(row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g))
    const path=cells[1]?.[1].match(/href="\/channel\/ja\/(UC[\w-]{22})\/videos\/([\w-]{11})\/"/)
    const views=count(cells[4]?.[0].match(/data-value="(\d+)"/)?.[1])
    if(!path||path[1]!==channel||views===null)continue
    const title=cells[1][1].replace(/<[^>]*>/g,"").replace(/&quot;/g,'"').replace(/&#0?39;|&apos;/g,"'").replace(/&amp;/g,"&").trim()
    const date=cells[2][1].match(/\d{4}\/\d{2}\/\d{2}/)?.[0].replace(/\//g,"-")
    const duration=cells[3][1].match(/(?:\d+:)?\d+:\d{2}/)?.[0]||""
    if(title&&date)list.set(path[2],{id:path[2],title,date,duration,views,
      likes:count(cells[5]?.[0].match(/data-value="(\d+)"/)?.[1])??undefined,
      comments:count(cells[6]?.[0].match(/data-value="(\d+)"/)?.[1])??undefined})
  }
  return [...list.values()].sort((a,b)=>b.views-a.views||b.date.localeCompare(a.date))
}
const uploadCache=new Map<string,Upload[]>()
function rememberUploads(id:string,rows:Upload[]){
  if(!uploadCache.has(id)&&uploadCache.size>=100)uploadCache.delete(uploadCache.keys().next().value!)
  uploadCache.set(id,Array.isArray(rows)?rows:[])
}
export function recentUploads(id:string){
  if(!uploadCache.has(id))rememberUploads(id,Storage.get<Upload[]>("now_uploads_"+id)||[])
  return uploadCache.get(id)!
}
