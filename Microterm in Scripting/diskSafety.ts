// Patches the local, already pinned 3.0 image. Never accept a partial patch.
export const DISK_PATCH = 'disk-safe-v1'
function edit(s:string,a:string,b:string){
  if(!a || s.split(a).length!==2)throw Error('Unsupported disk runtime: '+a.slice(0,50))
  return s.replace(a,()=>b)
}
function span(s:string,a:string,b:string,value:string){
  const i=s.indexOf(a),j=s.indexOf(b,i+1)
  if(i<0||j<=i)throw Error('Disk patch: '+a)
  return edit(s,s.slice(i,j),value+'\n')
}
// Sidecar first when migrating. Both slots must be durable before exposing a
// new size or touching an extent. An unclean interval can never resume old RAM.
const journal=String.raw`
let mtSeq=0,mtCurrent=0,mtDirty=false,mtFatal=false,mtEpoch='',mtManaged=false,mtExt=0,mtLock=null;
const mtNames=['meta.json','meta.alt.json'];
const mtId=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16).padStart(8,'0')).join('');
function mtFail(e){mtFatal=true;Atomics.store(ctrl,10,-1);postMessage({type:'mt-stop',error:String(e)})}
async function mtHash(value){const data=new TextEncoder().encode(JSON.stringify(value));return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('')}
async function mtSlot(i){
 let f;try{f=await diskDir.getFileHandle(mtNames[i])}catch(e){if(e.name==='NotFoundError')return null;throw e}
 const file=await f.getFile();if(file.size>4096)return false;
 const text=await file.text();let v;try{v=JSON.parse(text)}catch{return false}
 if(!v||v.extentBytes!==EXTENT_BYTES||!Number.isSafeInteger(v.sizeBytes)||v.sizeBytes<EXTENT_BYTES||v.sizeBytes%EXTENT_BYTES||!Number.isSafeInteger(v.writeGen)||v.writeGen<0||typeof v.seeded!=='boolean')return false;
 if(v.version===2&&i===0)return {...v,seq:0,legacy:true};
 const {checksum,...body}=v;
 if(v.version!==3||v.pack!==diskPackId||!Number.isSafeInteger(v.seq)||v.seq<1||typeof v.dirty!=='boolean'||!/^[a-f0-9]{32}$/.test(v.epoch)||await mtHash(body)!==checksum)return false;
 return v;
}
async function writeMeta(sizeBytes,dirty=false){
 if(mtFatal||!Number.isSafeInteger(mtSeq+1)||!Number.isSafeInteger(diskWriteGen))throw Error('Disk journal stopped');
 const obj={version:3,pack:diskPackId,extentBytes:EXTENT_BYTES,sizeBytes,seeded:diskSeeded,writeGen:diskWriteGen,epoch:mtEpoch,seq:++mtSeq,dirty};
 const checksum=await mtHash(obj),bytes=new TextEncoder().encode(JSON.stringify({...obj,checksum}));
 for(const i of [1-mtCurrent,mtCurrent]){
  const file=await diskDir.getFileHandle(mtNames[i],{create:true});const h=await createSyncAccessHandleWithRetry(file);
  try{h.truncate(0);
   if(h.write(bytes,{at:0})!==bytes.length)throw Error('Short metadata write');h.flush();
   const check=new Uint8Array(bytes.length);if(h.getSize()!==bytes.length||h.read(check,{at:0})!==bytes.length||!check.every((v,k)=>bytes[k]===v))throw Error('Disk journal readback');
  }finally{h.close()}
 }
 mtCurrent=1-mtCurrent;mtDirty=dirty;metaDirty=dirty;
}
function mtSuper(h){
 const bytes=new Uint8Array(1024);if(h.read(bytes,{at:1024})!==1024)return 0;
 const b=new DataView(bytes.buffer);if(b.getUint16(56,true)!==0xef53)return 0;
 const log=b.getUint32(24,true);if(log>6)return 0;
 const high=(b.getUint32(96,true)&128)?b.getUint32(336,true):0;
 const n=(high*4294967296+b.getUint32(4,true))*1024*2**log;
 return Number.isSafeInteger(n)&&n>=EXTENT_BYTES?n:0;
}
function mtCheck(){
 if(mtFatal)return;
 mtExt=mtManaged&&existingExtents.has(0)&&openHandles.has(0)?mtSuper(openHandles.get(0).handle):mtExt;
 if(mtExt>diskSizeBytes)throw Error('Filesystem exceeds disk');
 Atomics.store(ctrl,10,!mtManaged||mtExt===diskSizeBytes?1:0);
}
`
const loadJournal=String.raw`
  mtManaged=msg.mtManaged===true;
  // An exclusive OPFS handle is released by the browser even on worker loss.
  mtLock=await (await diskDir.getFileHandle('mt31.lock',{create:true})).createSyncAccessHandle();
  const slots=[await mtSlot(0),await mtSlot(1)];
  let maxEnd=0;
  for await(const [name,fh] of diskDir.entries()){
    if(mtNames.includes(name)||name==='mt31.lock')continue;
    if(!/^e(0|[1-9][0-9]*)$/.test(name)||fh.kind!=='file')throw Error('Unknown disk contents');
    const len=(await fh.getFile()).size,idx=Number(name.slice(1));
    if(!Number.isSafeInteger(idx)||len>EXTENT_BYTES)throw Error('Invalid disk extent');
    maxEnd=Math.max(maxEnd,idx*EXTENT_BYTES+Math.max(1,len));
  }
  const [a,b]=slots;mtCurrent=b&&(!a||b.seq>a.seq)?1:0;
  const v=slots[mtCurrent];
  if(!v&&(maxEnd||a!==null||b!==null))throw Error('No valid disk metadata; refusing to format');
  const other=slots[1-mtCurrent];
  if(v&&(maxEnd>v.sizeBytes||other&&(other.sizeBytes>v.sizeBytes||other.writeGen>v.writeGen||other.seq===v.seq&&other.checksum!==v.checksum)))throw Error('Disk journal conflict');
  const existingSize=v?v.sizeBytes:0;
  if(mtManaged&&v&&!maxEnd)throw Error('Missing filesystem extents');
  const recover=!!v&&(v.legacy||v.dirty||!other||v.checksum!==other.checksum);
  mtSeq=v?v.seq:0;diskSeeded=v?v.seeded:false;diskWriteGen=v?v.writeGen:0;
  if(recover)diskWriteGen++;
  mtEpoch=!v||recover?mtId():v.epoch;
  if(mtManaged&&v){const entry=await openExtent(0,false);mtExt=mtSuper(entry.handle);if(!mtExt||mtExt>existingSize)throw Error('Unsafe ext4 superblock; refusing to format')}
`
export function patchDiskWorker(source:string){
 let s=span(source,'async function writeMeta(sizeBytes) {','async function initDisk(msg)',journal)
 s=span(s,'  let existingSize = 0;','  const reqSize =',loadJournal)
 s=edit(s,'if (diskSizeBytes !== existingSize || seededNow) {',`if(mtManaged&&!v&&(!seededNow||!openHandles.has(0)||!mtSuper(openHandles.get(0).handle)))throw Error('Missing ext4 template');
  if (diskSizeBytes !== existingSize || seededNow || recover) {`)
 s=edit(s,"  postMessage({\n    type: 'ready',",`  mtCheck();
  postMessage({
    type:'ready',mtEpoch,recover,existingSize,`)
 s=edit(s,'async function doWrite(offset, len) {',`async function doWrite(offset, len) {
  if(!mtDirty)await writeMeta(diskSizeBytes,true);`)
 const writes=s.split('entry.handle.write(view, {at: inExt + extDone});')
 if(writes.length!==3)throw Error('Disk write sites')
 s=writes.join("if(entry.handle.write(view,{at:inExt+extDone})!==piece)throw Error('Short disk write');")
 s=edit(s,'done = await doWrite(offset, Math.min(len, payload.byteLength));',`done = await doWrite(offset, Math.min(len, payload.byteLength));
      if(offset<2048&&offset+len>1024)mtCheck();`)
 s=edit(s,'    let done = 0;',`    if(mtFatal)throw Error('Disk stopped');\n    let done = 0;`)
 s=edit(s,"    postMessage({\n      type: 'io-error',","    mtFail(err);postMessage({\n      type: 'io-error',")
 s=edit(s,'      } catch (_) {}\n    });\n  }, 1000);','      } catch (e) {mtFail(e)}\n    });\n  }, 1000);')
 s=edit(s,'      oldest.handle.close();\n    } catch (_) {}','    } finally {oldest.handle.close()}')
 s=edit(s,'      closeAllHandles();\n    }','      closeAllHandles();mtLock?.close();mtLock=null;\n    }')
 s=edit(s,"      postMessage({type: 'closed'});","      mtLock?.close();mtLock=null;postMessage({type: 'closed'});")
 s=edit(s,'async function wipeDisk() {','async function wipeDisk() {\n  mtLock?.close();mtLock=null;')
 return s
}

export function patchDiskVm(source:string){
 let s=edit(source,'  snapshotMetaTemplate = {',`  snapshotMetaTemplate = {
    diskEpoch:message.dataDisk?.mtEpoch||'',`)
 s=edit(s,'snapMeta.dataDiskSizeBytes === snapshotMetaTemplate.dataDiskSizeBytes &&',`snapMeta.diskEpoch === snapshotMetaTemplate.diskEpoch &&
      snapMeta.dataDiskSizeBytes === snapshotMetaTemplate.dataDiskSizeBytes &&`)
 return edit(s,'      opfsDiskInode.flush();',`      if(!opfsDiskInode.flush()){
        postMessage({type:'snapshot-saved',ok:false,status:1});return;
      }`)
}

// Reserve 1 GiB total. Credit up to 384 MiB of already stored pack files. A
// small requested floor keeps an existing disk mounted without shrinking it.
const select=String.raw`let e=await la(l);const mtQ=await navigator.storage?.estimate?.().catch(()=>null),mtG=1073741824,
 mtAvail=mtQ&&Number.isFinite(mtQ.usage)&&mtQ.quota>0?Math.max(0,mtQ.quota-mtQ.usage):null,
 mtFree=Number(new URLSearchParams(location.search).get('mt_free'))*1048576,
 mtPack=await (async()=>{try{const d=await(await navigator.storage.getDirectory()).getDirectoryHandle('microterm-pack-cache');let n=0;async function count(dir,depth){for await(const h of dir.values()){if(h.kind==='file')n+=(await h.getFile()).size;else if(depth<2)await count(h,depth+1)}}await count(d,0);return Math.min(n,384*1048576)}catch{return 0}})(),
 mtBudget=Math.min(mtAvail===null?0:mtAvail+mtPack,mtFree||0);
 if(mtFree>0&&mtFree<512*1048576||mtAvail!==null&&mtAvail<256*1048576)throw Error('Insufficient disk headroom');
 if(mtBudget>=2*mtG){e=([8,4,2,1].find(x=>mtBudget>=(x+1)*mtG)||1)*mtG}
 else if(mtFree>0&&mtAvail!==null){e=Math.min(e,mtBudget>=mtG?512*1048576:256*1048576)}
 else e=Math.min(e,512*1048576);
 if(!(e>0)||!navigator.storage?.getDirectory)throw Error('Persistent disk unavailable');
 window.__mtDisk={requested:e,freeDevice:mtFree>0?mtFree:null,quota:mtQ?.quota??null,available:mtAvail,packCredit:mtPack};`
export function patchDiskMain(source:string){
 let s=edit(source,'let e=await la(l);',select)
 s=edit(s,'targetBytes:e,isIOS:l','targetBytes:e,mtManaged:true,isIOS:l')
 s=edit(s,'s({sizeBytes:Number(n.sizeBytes)||e,',`s({mtEpoch:n.mtEpoch,previous:n.existingSize,recover:n.recover,sizeBytes:Number(n.sizeBytes)||e,`)
 s=edit(s,'u={ctrlSab:t,payloadSab:r,sizeBytes:s.sizeBytes,opPort:i.port2}',`u={ctrlSab:t,payloadSab:r,sizeBytes:s.sizeBytes,opPort:i.port2,mtEpoch:s.mtEpoch};
 if(!s.mtEpoch)throw Error('Disk worker mismatch');
 Object.assign(window.__mtDisk,{size:s.sizeBytes,previous:s.previous,recovered:s.recover});
 window.__mtDiskState=()=>({...window.__mtDisk,verified:Atomics.load(this.diskCtrl,10)===1});
 a.addEventListener('message',event=>{if(event.data?.type==='mt-stop'){window.__mtDiskError=event.data.error;this.options.onError?.(event.data.error)}})`)
 s=edit(s,'catch(e){this.diskWorker&&=',`catch(e){window.__mtDiskError=String(e);window.__mtRestore={state:'disk: '+String(e)};this.diskWorker&&=`)
 s=edit(s,'String(e)})}let d=Math.max(1,Math.min(64,Math.trunc(navigator.hardwareConcurrency',`String(e)});throw e}let d=Math.max(1,Math.min(64,Math.trunc(navigator.hardwareConcurrency`)
 return edit(s,'requestLiveSnapshot(){if(this.snapshotInFlight',`requestLiveSnapshot(){if(!this.diskCtrl||Atomics.load(this.diskCtrl,10)!==1)return;if(this.snapshotInFlight`)
}
