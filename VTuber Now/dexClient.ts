import {getOrg} from "./org"
// Holodex API v2 · public license & disclaimer (sections 1–6): https://docs.holodex.net/
import {fetch,type AbortSignal} from "scripting"
const entry="holodex.public.v2"
export function dexKey(){
  try{return typeof Keychain==="undefined"?"":Keychain.get(entry)?.trim()||""}catch{return ""}
}
export function setDexKey(value:string){
  try{
    if(!value)return !dexKey()||Keychain.remove(entry)
    return Keychain.set(entry,value,{synchronizable:false})&&dexKey()===value
  }catch{return false}
}
export const livePath=()=>"live?org="+encodeURIComponent(getOrg())+"&max_upcoming_hours=72&include=live_info&limit=50"
type Params={key?:string,body?:Record<string,unknown>|string,signal?:AbortSignal,timeout?:number}
export function reason(error:unknown){
  return error instanceof DexError?error.message:"网络暂时不可用"
}
class DexError extends Error {}
let retryAt=0
const inflight=new Map<string,Promise<unknown>>()
async function request(path:string,opt:Params){
  const key=opt.key??dexKey()
  if(!key)throw new DexError("请先连接 Holodex")
  if(Date.now()<retryAt)throw new DexError("请求频繁，请稍后刷新")
  if(!/^(?:live|videos|channels|search)(?:[?/]|$)/.test(path)||path.includes("..")||/[\r\n\\#]/.test(path))throw new DexError("无效的数据地址")
  const res=await fetch("https://holodex.net/api/v2/"+path,{
    headers:{"X-APIKEY":key,"Accept":"application/json",...(opt.body?{"Content-Type":typeof opt.body==="string"?"application/x-ndjson":"application/json"}:{})},
    method:opt.body?"POST":"GET",body:typeof opt.body==="string"?opt.body:opt.body?JSON.stringify(opt.body):undefined,signal:opt.signal,
    timeout:opt.timeout||10,shouldAllowRedirect:async()=>false
  })
  if(res.status===429){retryAt=Date.now()+60000;throw new DexError("请求频繁，请稍后刷新")}
  if(res.status===401||res.status===403){
    const message=await res.text().catch(()=>"")
    throw new DexError(/cloudflare|1010|challenge/i.test(message)?"站点未允许此次连接":"接口拒绝访问，请检查 API Key 和权限")
  }
  if(!res.ok)throw new DexError("接口暂不可用 · "+res.status)
  const data=await res.json()
  if(!data||typeof data!=="object"||"error" in data)throw new DexError("未收到有效数据")
  return data
}
export async function dex<T>(path:string,opt:Params={}):Promise<T>{
  if(opt.key||opt.signal)return await request(path,opt) as T
  const id=path+" "+JSON.stringify(opt.body||null)
  let req=inflight.get(id)
  if(!req){
    req=request(path,opt).finally(()=>inflight.delete(id))
    inflight.set(id,req)
  }
  return await req as T
}
