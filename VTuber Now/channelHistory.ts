import {fetch} from "scripting"
type Counts={id:string,subscriber_count?:number,view_count?:number}
type Row=[number,number|null,number|null]
type Store=Record<string,Row[]>
const key="now_channel_days_v1",day=86400000
let memo:Store|undefined
function history(){
  return memo??=Storage.get<Store>(key)||{}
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
  if(changed)try{Storage.set(key,all)}catch{}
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
export function backfill(id:string){
  const timestampKey="now_daily_"+id
  if(!/^UC[\w-]{22}$/.test(id))return Promise.resolve(false)
  if(Date.now()-(Storage.get<number>(timestampKey)||0)<day/2)return Promise.resolve(true)
  const prev=pending.get(id)
  if(prev)return prev
  const task=(async()=>{
    const res=await fetch("https://digitalcreators.jp/channel/ja/"+id+"/videos",{timeout:9})
    if(!res.ok)return false
    const rows=parseHistory(await res.text(),id)
    if(!rows.length)return false
    const all=history(),byDate=new Map(rows.map(r=>[r[0],r]))
    for(const [d,a,b] of all[id]||[]){
      const base=byDate.get(d)
      byDate.set(d,[d,a??base?.[1]??null,b??base?.[2]??null])
    }
    all[id]=Array.from(byDate.values()).sort((a,b)=>a[0]-b[0])
    Storage.set(key,all)
    Storage.set(timestampKey,Date.now())
    return true
  })().catch(()=>false).finally(()=>pending.delete(id))
  pending.set(id,task)
  return task
}
