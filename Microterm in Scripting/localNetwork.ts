import {createConnection} from 'node:net'
import {Buffer} from 'node:buffer'
import {makeGrants,matchesSocket} from './fakeIP'
import {fakeRange,makeResolver,publicIPv4} from './networkDNS'
import {networkPage} from './networkPage'

import {makeForward,INBOUND} from './forward'
// No listener until explicitly enabled. Each VM controller has its own bounded socket pool. Only messages
// from the selected origin's main VM document may create or access sockets.
export async function attachLocalNetwork(w:WebViewController,origin:string,fakeIP=false,onForwardChange?:()=>void){
  const lookup=await makeResolver(fakeIP)
  let grants:ReturnType<typeof makeGrants>|undefined
  if(fakeIP)try{grants=makeGrants(lookup)}catch{} // optional; public traffic still works
  const stats={fakeAvailable:!!grants,fakeOffers:0,fakeDenied:0,fakeConnected:0,dials:0,connected:0,up:0,down:0,dns:0,dnsHits:0,dnsErrors:0,dnsMaxMs:0,failed:0,denied:0,invalidFrame:0,resets:0,closed:0}
  // Per-controller, positive public A answers only. Never persist across a network reset.
  const answers=new Map<string,{ip:string,at:number}>()
  const flows=new Map<number,any>()
  let stopped=false,high=0,epoch=0,quota=48,timestamp=Date.now()
  const forwarding=makeForward(w,origin,flows,dispose,onForwardChange)
  function dispose(id:number){
    const f=flows.get(id);if(!f)return
    flows.delete(id);stats.closed++
    if(f.inbound)forwarding.forget(id)
    clearTimeout(f.connectTimer);f.done?.('error');f.writable?.('error');f.wake?.();f.socket.destroy()
  }
  function reset(){forwarding.stop();epoch++;grants?.clear();answers.clear();stats.resets++;for(const id of Array.from(flows.keys()))dispose(id)}
  function shutdown(){if(!stopped){stopped=true;forwarding.shutdown();reset()}}
  const root=origin+'/'
  function valid(url:string|null){return !!url && url.split(/[?#]/,1)[0]===root && /[?&]mt_nat=1(?:&|#|$)/.test(url.split('#')[0])}
  await w.addScriptMessageHandler('mtLocalIO',async(m:any,info)=>{
    const frame=info?.frame,so=frame?.securityOrigin
    if(stopped)return 'error'
    if(!frame?.isMainFrame||!so||so.protocol!=='http'||so.host!=='127.0.0.1'||'http://127.0.0.1:'+so.port!==origin||!valid(frame.url)){
      stats.invalidFrame++;return 'error'
    }
    const id=m?.id
    if(!Number.isSafeInteger(id)||id<0)return 'error'
    try{
      if(m.op==='reset'){reset();high=0;return 'ok'}
      if(m.op==='dns'||m.op==='open'){
        const now=Date.now();quota=Math.min(48,quota+Math.max(0,now-timestamp)/100);timestamp=now
        if(quota<1){stats.denied++;return 'error'}quota--
      }
      if(m.op==='dns'){
        const gen=epoch,now=Date.now(),name=m.name
        stats.dns++
        const hit=answers.get(name)
        if(!fakeIP && hit && now>=hit.at && now-hit.at<30000){stats.dnsHits++;return hit.ip}
        answers.delete(name)
        try {
          const answer=await lookup(name)
          if(gen!==epoch||stopped)return 'error'
          if(fakeRange(answer)){
            if(grants?.offer(name,answer)){stats.fakeOffers++;return '~'+answer}
            stats.fakeDenied++;return 'error'
          }
          if(!fakeIP&&publicIPv4(answer)){
            if(answers.size>=64)answers.delete(answers.keys().next().value!)
            answers.set(name,{ip:answer,at:Date.now()})
          }
          return answer
        }catch{stats.dnsErrors++;stats.failed++;return 'error'}
        finally{stats.dnsMaxMs=Math.max(stats.dnsMaxMs,Date.now()-now)}
      }
      if(m.op==='open'){
        if(id<=high||id>=INBOUND||flows.size>=12||!Number.isInteger(m.port)||m.port<1||m.port>65535){stats.denied++;return 'error'}
        high=id
        const gen=epoch,normal=publicIPv4(m.ip)
        const grant=(!normal&&grants&&fakeRange(m.ip))?await grants.authorize(m.ip,m.port):null
        if(!normal&&(!grant||!grants?.fresh(grant)||!grants.same(grant,m.port)||gen!==epoch||stopped||flows.size>=12)){
          if(fakeRange(m.ip))stats.fakeDenied++
          stats.denied++;return 'error'
        }
        stats.dials++
        // Numeric address only. Never re-resolve a hostname after the policy check.
        const s=createConnection({host:m.ip,port:m.port,family:4,noDelay:true,allowHalfOpen:true,keepAlive:true,keepAliveInitialDelay:60000})
        const f:any={socket:s,grant,port:m.port,q:[],size:0,eof:false,ready:false};flows.set(id,f)
        return await new Promise<string>(resolve=>{
          f.done=resolve;f.connectTimer=setTimeout(()=>dispose(id),12000)
          s.on('connect',()=>{if(flows.get(id)!==f)return
            if(grant){
              if(!grants?.fresh(grant)||!grants.same(grant,m.port)||!matchesSocket(grant,s)){stats.fakeDenied++;dispose(id);return}
              stats.fakeConnected++
            }
            clearTimeout(f.connectTimer);stats.connected++;f.ready=true;resolve('ok')})
          s.on('error',()=>{if(flows.get(id)!==f)return;stats.failed++;dispose(id)})
          s.on('end',()=>{f.eof=true;f.wake?.()})
          s.on('close',()=>{f.eof=true;f.wake?.();if(!f.ready&&flows.get(id)===f)dispose(id)})
          // TCP keepalive detects an unreachable peer; an idle shell is not an error.
          s.on('data',(b:any)=>{
            if(flows.get(id)!==f)return
            if(f.size+b.length>524288){dispose(id);return}
            stats.down+=b.length;f.q.push(Buffer.from(b));f.size+=b.length
            if(f.size>=98304)s.pause();f.wake?.()
          })
        })
      }
      const f=flows.get(id);if(!f)return 'error'
      if(m.op==='drop'){dispose(id);return 'ok'}
      if(f.inbound&&m.op==='accepted'&&!f.ready){clearTimeout(f.connectTimer);f.ready=true;return 'ok'}
      if(!f.ready)return 'error'
      if(f.grant&&!grants?.same(f.grant,f.port)){dispose(id);return 'error'}
      if(m.op==='fin'&&!f.fin){f.fin=true;f.socket.end();return 'ok'}
      if(m.op==='write'&&!f.fin&&!f.writable&&typeof m.b==='string'&&m.b.length<=32768){
        const b=Buffer.from(m.b,'base64');stats.up+=b.length
        return await new Promise<string>(resolve=>{f.writable=resolve;f.socket.write(b,(e:any)=>{f.writable=null;resolve(e?'error':'ok')})})
      }
      if(m.op==='read'&&!f.wake){
        if(!f.size&&!f.eof)await new Promise<void>(resolve=>{const timer=setTimeout(()=>f.wake?.(),750);f.wake=()=>{clearTimeout(timer);f.wake=null;resolve()}})
        if(flows.get(id)!==f)return 'error'
        if(!f.size)return f.eof?'eof':'wait'
        const b=Buffer.concat(f.q),n=Math.min(24576,b.length)
        f.q=b.length===n?[]:[b.subarray(n)];f.size-=n;if(f.size<32768)f.socket.resume()
        return ':'+b.subarray(0,n).toString('base64')
      }
    } catch {stats.failed++;dispose(id)}
    return 'error'
  },{includeFrameInfo:true})
  await w.addUserScript({source:`(()=>{if(location.origin!==${JSON.stringify(origin)}||location.pathname!=='/'||new URLSearchParams(location.search).get('mt_nat')!=='1')return;\n${networkPage}\nwindow.__mtLocalWire=makeWire})()`,injectionTime:'documentStart',forMainFrameOnly:true})
  return {shutdown,stats,forwarding}
}
