import {createServer,type Socket} from 'node:net'
import {Buffer} from 'node:buffer'
import {t} from './i18n'
const loop='127.0.0.1'
export const INBOUND=1000000000
function port(value:unknown){
  if(typeof value==='string'&&/^[1-9][0-9]{0,4}$/.test(value))value=Number(value)
  if(typeof value!=='number'||!Number.isInteger(value)||value<1024||value>65535)throw Error(t('forwardRange'))
  return value
}
// One session-scoped TCP listener, independent from the VM's HTTP origin.
// No destination address, bind address or listener control comes from the page.
export function makeForward(w:WebViewController,origin:string,flows:Map<number,any>,dispose:(id:number)=>void,changed?:()=>void){
  function notify(){try{changed?.()}catch{}}
  type State={server:ReturnType<typeof createServer>,guestPort:number,localPort:number,active:boolean,fail?:(error:Error)=>void}
  let live:State|null=null,serial=INBOUND,closed=false,epoch=0
  function status(){
    if(!live?.active)return null
    const {localPort,guestPort}=live
    return {localPort,guestPort,url:`http://${loop}:${localPort}/`,connections:Array.from(flows.keys()).filter(id=>id>=INBOUND).length}
  }
  function stop(){
    epoch++
    const old=live;if(!old)return false
    live=null;old.active=false;old.fail?.(Error(t('forwardClosed')))
    try{if(old.server.listening)old.server.close()}catch{}
    for(const id of Array.from(flows.keys()))if(id>=INBOUND)dispose(id)
    notify()
    return true
  }
  function forget(id:number){
    if(!closed)void w.callAsyncJavaScript(`if(location.origin===origin&&location.pathname==='/')window.__mtUnforward?.(id);return true`,{id,origin}).catch(()=>{})
  }
  function accept(state:State,s:Socket){
    s.on('error',()=>{})
    if(closed||live!==state||!state.active||s.remoteAddress!==loop||s.localAddress!==loop||flows.size>=12||Array.from(flows.keys()).filter(k=>k>=INBOUND).length>=6){s.destroy();return}
    const id=++serial
    const f:any={socket:s,port:state.guestPort,q:[],size:0,eof:false,ready:false,inbound:true}
    flows.set(id,f)
    const kill=()=>{if(flows.get(id)===f)dispose(id)}
    f.connectTimer=setTimeout(kill,12000)
    s.setTimeout(120000,kill)
    s.on('error',kill);s.on('close',()=>{if(!f.fin||!f.ready)kill();else{f.eof=true;f.wake?.()}})
    s.on('end',()=>{f.eof=true;f.wake?.()})
    s.on('data',(b:any)=>{
      if(flows.get(id)!==f)return
      if(f.size+b.length>524288){kill();return}
      f.q.push(Buffer.from(b));f.size+=b.length
      if(f.size>=98304)s.pause();f.wake?.()
    })
    void w.callAsyncJavaScript(`if(location.origin!==origin||location.pathname!=='/'||typeof window.__mtForward!=='function')return false;return await window.__mtForward(id,port)`,{origin,id,port:state.guestPort}).then(ok=>{
      if(ok!==true)kill();else if(flows.get(id)!==f)forget(id)
    }).catch(kill)
  }
  async function start(guest:unknown,local:unknown){
    const guestPort=port(guest),localPort=port(local??guest)
    if(localPort===18920||origin==='http://'+loop+':'+localPort)throw Error(t('forwardReserved'))
    if(closed)throw Error(t('forwardClosed'))
    const token=epoch
    // A listener requires a live wire, not an already-listening guest application.
    const enabled=await w.callAsyncJavaScript(`return location.origin===origin&&location.pathname==='/'&&new URLSearchParams(location.search).get('mt_nat')==='1'&&typeof window.__mtForward==='function'&&typeof window.__mtUnforward==='function'`,{origin})
    if(closed||token!==epoch)throw Error(t('forwardClosed'))
    if(enabled!==true)throw Error(t('forwardNeedVM'))
    if(live){if(live.active&&live.guestPort===guestPort&&live.localPort===localPort)return status()!;throw Error(t('forwardBusy'))}
    const server=createServer({allowHalfOpen:true,noDelay:true},s=>accept(state,s))
    const state:State={server,guestPort,localPort,active:false};live=state
    try{
      await new Promise<void>((resolve,reject)=>{
        state.fail=reject
        server.on('error',(e:any)=>{reject(e?.code==='EADDRINUSE'?Error(t('forwardReserved')):e);if(live===state)stop()})
        server.on('close',()=>{if(live===state)stop()})
        server.listen({host:loop,port:localPort,backlog:8},()=>{
          const a=server.address()
          if(closed||live!==state||a?.address!==loop||a?.port!==localPort){server.close();reject(Error(t('forwardClosed')));return}
          state.active=true;state.fail=undefined;notify();resolve()
        })
      })
      if(!state.active||state!==live)throw Error(t('forwardClosed'))
      return status()!
    }catch(e){if(live===state)stop();throw e}
  }
  return {start,stop,status,forget,shutdown:()=>{closed=true;stop()}}
}
