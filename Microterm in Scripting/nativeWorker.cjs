// Served only for native volumes. Synchronous SAB requests are serialized;
// the host acknowledges each bounded write before the guest sees success.
module.exports=String.raw`
const S=262144, B=65536
let lock,ws,ctrl,payload,map,capacity=0,gen=0,stored=0,creating=false,failed=false,closing=false,chain=Promise.resolve()
const cache=new Map()
function fail(e){
 if(failed)return
 failed=true
 if(ctrl){Atomics.store(ctrl,10,-1);Atomics.store(ctrl,5,0);Atomics.store(ctrl,0,3);Atomics.notify(ctrl,0)}
 postMessage({type:'mt-stop',error:String(e)})
 try{ws?.close()}catch{}
}
function publish(){
 Atomics.store(ctrl,7,Math.floor(gen/4294967296));Atomics.store(ctrl,6,gen>>>0)
 Atomics.store(ctrl,13,Math.floor(stored/4294967296));Atomics.store(ctrl,12,stored>>>0)
}
function rpc(op,pos=0,n=0,data=null){
 return new Promise((res,rej)=>{
  if(failed||ws.readyState!==1)return rej(Error('Volume offline'))
  const buf=new Uint8Array(16+(data?n:0)),v=new DataView(buf.buffer)
  buf[0]=op;v.setUint32(4,pos,true);v.setUint32(8,Math.floor(pos/4294967296),true);v.setUint32(12,n,true)
  if(data)buf.set(data,16)
  const timer=setTimeout(()=>{rej(Error('Volume timeout'));ws.close()},15000)
  ws.onclose=e=>{clearTimeout(timer);const err=Error('Volume closed '+e.code);rej(err);if(!closing)fail(err)}
  ws.onmessage=e=>{
   clearTimeout(timer)
   const a=new Uint8Array(e.data)
   if(op===1||op===5||op===6){if(op===1&&a.length!==n)return rej(Error('Short read'));return res(a)}
   if(a.length!==16)return rej(Error('Short ACK'))
   const d=new DataView(a.buffer),next=d.getUint32(0,true)+d.getUint32(4,true)*4294967296
   if(next!==gen+(op===2?1:0))return rej(Error('Volume generation mismatch'))
   gen=next;stored=d.getUint32(8,true)+d.getUint32(12,true)*4294967296;res(null)
  };ws.send(buf)
 })
}
async function verify(){
 const a=await rpc(1,1024,1024),d=new DataView(a.buffer)
 if(d.getUint16(56,true)!==0xef53||d.getUint32(24,true)!==2){if(creating)return;throw Error('Invalid ext4 header')}
 creating=false
 const size=d.getUint32(4,true)*4096
 if(!size||size>capacity)throw Error('Invalid ext4 size')
 Atomics.store(ctrl,10,Number(size===capacity))
}
async function transfer(write,pos,len){
 for(let j=0;j<len;){
   const off=pos+j,idx=Math.floor(off/S),page=Math.floor(off/B)*B,at=off-page,n=Math.min(len-j,B-at),v=payload.subarray(j,j+n)
   const exists=map[idx>>3]&(1<<(idx&7))
   if(write){
    if(exists||v.some(x=>x!==0)){
      await rpc(2,off,n,v);map[idx>>3]|=1<<(idx&7)
      if(cache.has(page))cache.get(page).set(v,at)
    }
   }else if(!exists)v.fill(0)
   else{
     let a=cache.get(page)
     if(!a){a=await rpc(1,page,B);if(cache.size>=128)cache.delete(cache.keys().next().value)}
     else cache.delete(page)
     cache.set(page,a);v.set(a.subarray(at,at+n))
   }
   j+=n
 }
}
async function op(){
 if(failed||Atomics.load(ctrl,0)!==1)return
 const code=ctrl[1],pos=(ctrl[2]>>>0)+(ctrl[3]>>>0)*4294967296,n=ctrl[4]>>>0
 if(code===1||code===2){
   if(n>payload.length||!Number.isSafeInteger(pos)||pos+n>capacity)throw Error('Volume bounds')
   await transfer(code===2,pos,n)
   if(code===2&&pos<2048&&pos+n>1024)await verify()
 }else if(code===3||code===4)await rpc(code)
 else throw Error('Unknown operation')
 publish();Atomics.store(ctrl,5,code<=2?n:0);Atomics.store(ctrl,0,2);Atomics.notify(ctrl,0)
}
async function init(m){
 if(ctrl||!m.mtKey||m.packId!=='debian-arm64-ios')throw Error('Invalid native disk session')
 ctrl=new Int32Array(m.ctrlSab);payload=new Uint8Array(m.payloadSab)
 const dir=await navigator.storage.getDirectory()
 lock=await(await dir.getFileHandle('microterm-native.lock',{create:true})).createSyncAccessHandle()
 await new Promise((res,rej)=>{
  ws=new WebSocket('ws://'+location.host+'/__volume',m.mtKey);ws.binaryType='arraybuffer';ws.onerror=()=>rej(Error('Volume unavailable'));ws.onopen=res
 })
 const v=JSON.parse(new TextDecoder().decode(await rpc(5)))
 capacity=v.cap;gen=v.gen;stored=v.bytes;creating=v.fresh
 if(capacity<m.targetBytes||capacity>137438953472||!Number.isSafeInteger(gen))throw Error('Volume identity')
 map=await rpc(6);if(map.length!==capacity/S/8)throw Error('Bad map')
 if(!creating)await verify()
 publish();m.opPort.onmessage=()=>{chain=chain.then(op).catch(fail)};m.opPort.start()
 postMessage({type:'ready',mtEpoch:v.epoch,recover:v.recover,existingSize:v.previous,sizeBytes:capacity,seeded:!creating,seededNow:false,writeGen:gen})
}
self.onmessage=({data:m})=>{
 if(m.type==='init')chain=chain.then(()=>init(m)).catch(e=>{postMessage({type:'error',error:String(e)});fail(e)})
 else if(m.type==='op')chain=chain.then(op).catch(fail)
 else if(m.type==='close')chain=chain.then(async()=>{closing=true;if(!failed)await rpc(4);ws?.close();lock?.close();postMessage({type:'closed'})}).catch(fail)
 else if(m.type==='wipe')postMessage({type:'wipe-error',error:'Native reset is not supported'})
}
`
