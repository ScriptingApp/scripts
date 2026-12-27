import {fakeRange,internetName} from './networkDNS'
import {bindPath} from './tunnelPath'

type Route={stamp:string,addr:string}
type Grant=Route & {ip:string,name:string,at:number}
export function matchesSocket(g:Grant,s:any){return s.remoteAddress===g.ip&&s.localAddress===g.addr}

// Device-local preference. Read it at each VM start, including headless starts.
const preference='microterm.fakeIP.v1'
export function fakeIPEnabled(){
  try {const v=Storage.get<boolean>(preference);return v===null||v===true} catch{return false}
}
export function setFakeIPEnabled(value:boolean){
  try {return Storage.set(preference,value)&&Storage.get<boolean>(preference)===value} catch{return false}
}

// Trust the current tunnel's DNS mappings unless disabled. Never grant an address
// range, dial by hostname, or terminate the guest's TLS here.
export function makeGrants(lookup:(name:string)=>Promise<string>,path=bindPath(),now=Date.now){
  const map=new Map<string,Grant>()
  let pending=0
  function clear(){map.clear()}
  function fresh(g:Grant){
    const age=now()-g.at
    return age>=0&&age<20000&&map.get(g.ip)===g
  }
  function same(g:Grant,port:number){
    const p=path(g.ip,port)
    if(!p||p.stamp!==g.stamp||p.addr!==g.addr){clear();return false}
    return true
  }
  function offer(name:string,ip:string){
    if(!internetName(name)||!fakeRange(ip))return false
    const p=path(ip);if(!p){clear();return false}
    const old=map.get(ip)
    if(old&&fresh(old)){
      if(old.name!==name){map.delete(ip);return false}
      if(old.stamp!==p.stamp||old.addr!==p.addr){clear();return false}
      if(now()-old.at<10000)return true
    }
    for(const [key,g] of map)if(!fresh(g)||g.name===name||p.stamp!==g.stamp)map.delete(key)
    if(map.size>=64)map.delete(map.keys().next().value!)
    map.set(ip,{...p,name,ip,at:now()});return true
  }
  async function authorize(ip:string,port:number){
    const g=map.get(ip)
    if(!g||!Number.isInteger(port)||port<1||port>65535||!fresh(g)||pending>=6||!same(g,port))return null
    pending++
    try {
      if(await lookup(g.name)!==ip){if(map.get(ip)===g)map.delete(ip);return null}
      return fresh(g)&&same(g,port)?g:null
    }catch{return null}finally{pending--}
  }
  return {offer,authorize,clear,same,fresh}
}
