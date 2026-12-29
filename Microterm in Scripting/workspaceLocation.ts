import {scoped,directory,current,assertActive} from './generation'
import {workspaceAuthority,type WorkspaceFence} from './workspaceAuthority'
import {sharedIO,nativeIO} from './workspaceIO'
import {transferPage} from './workspaceTransfer'
import {workspaceSlot} from './workspacePortable'
export type NativeLocation={kind:'app'|'icloud';id:string;epoch:number;pin:string;digest:string}
export type WorkspaceLocation=NativeLocation|{kind:'opfs'}
type Selector={revision:number;active:WorkspaceLocation;previous:WorkspaceLocation|null}
function check(x:unknown):asserts x{if(!x)throw Error('Workspace state unavailable')}
function validate(v:any):WorkspaceLocation{
 check(v&&typeof v==='object')
 if(v.kind==='opfs')return {kind:'opfs'}
 check(v.kind==='icloud'||v.kind==='app');workspaceSlot(v.id,v.epoch)
 check(typeof v.pin==='string'&&v.pin.length>0&&v.pin.length<=180)
 check(v.kind==='app'?v.digest===''&&v.epoch===0:typeof v.digest==='string'&&/^[a-f0-9]{64}$/.test(v.digest))
 return {kind:v.kind,id:v.id,epoch:v.epoch,pin:v.pin,digest:v.digest}
}
function nonce(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')}
export function workspaceLocation(base:string,generation=current(),test?:{key:string,cloud:string}){
 const key=scoped(test?.key||'microterm.workspace.v1',generation)
 const folder=directory(base,generation)+'/workspaces'
 const marker=folder+'/selector-v1'
 const signature='microterm.workspace.v1:'+(generation||'legacy')
 function cloud(){
  if(!FileManager.isiCloudEnabled)throw Error('iCloud unavailable')
  return (test?.cloud||FileManager.iCloudDocumentsDirectory.replace(/\/$/,'')+'/Microterm Workspaces').replace(/\/{2,}/g,'/')
 }
 const canonical=(s:string)=>(s.startsWith('/var/')?'/private'+s:s).replace(/\/{2,}/g,'/').replace(/\/$/,'')
 const hub=()=>workspaceAuthority(base+'/workspace-station',cloud())
 function fence(v:NativeLocation):WorkspaceFence{check(v.kind==='icloud');return {local:canonical(base+'/workspace-station'),cloud:canonical(cloud()),id:v.id,pin:v.pin,epoch:v.epoch,digest:v.digest}}
 function state():Selector{
  const marked=FileManager.existsSync(marker)
  if(!Storage.contains(key)){check(!marked);return {revision:0,active:{kind:'opfs'},previous:null}}
  check(marked&&FileManager.readAsStringSync(marker)===signature)
  const s=Storage.get<Selector>(key);check(s&&Number.isSafeInteger(s.revision)&&s.revision>0)
  return {revision:s.revision,active:validate(s.active),previous:s.previous===null?null:validate(s.previous)}
 }
 async function open(loc:WorkspaceLocation=state().active){
  const v=validate(loc);if(v.kind==='opfs')return undefined
  const io=v.kind==='icloud'?await sharedIO(fence(v)):await nativeIO(folder+'/'+v.id,v.pin)
  return {io,generation,slot:workspaceSlot(v.id,v.epoch)}
 }
 // Only complete a first setup whose marker landed but selector write was interrupted.
 function interrupted(){return FileManager.existsSync(marker)&&FileManager.readAsStringSync(marker)===signature&&!Storage.contains(key)}
 async function completeFirst(w:WebViewController,loc:NativeLocation){
  assertActive(generation);check(interrupted());const active=validate(loc),next=await open(active);check(next)
  try{await transferPage(w,generation).side(next.slot)}finally{next.io.close()}
  assertActive(generation);check(interrupted())
  const value={revision:1,active,previous:{kind:'opfs'}}
  check(Storage.set(key,value));check(JSON.stringify(state())===JSON.stringify(value))
 }
 async function commit(w:WebViewController,before:Selector,loc:WorkspaceLocation){
  assertActive(generation);check(JSON.stringify(state())===JSON.stringify(before));const active=validate(loc)
  const next=await open(active)
  if(next){try{await transferPage(w,generation).side(next.slot)}finally{next.io.close()}}
  else{check(await w.callAsyncJavaScript(`const t=await navigator.storage.getDirectory(),d=g?await t.getDirectoryHandle(g):t;await d.getDirectoryHandle('microterm-workspace');return true`,{g:generation}))}
  const value={revision:before.revision+1,active,previous:before.active}
  assertActive(generation);check(JSON.stringify(state())===JSON.stringify(before))
  if(!before.revision){
   FileManager.createDirectorySync(folder,true);check(!FileManager.existsSync(marker))
   FileManager.writeAsStringSync(marker,signature);check(FileManager.readAsStringSync(marker)===signature)
  }
  check(Storage.set(key,value));check(JSON.stringify(state())===JSON.stringify(value));return state()
 }
 async function stage(w:WebViewController,before:Selector,kind:'app'|'icloud',copy:boolean,cancel?:()=>boolean){
  assertActive(generation);check(before.active.kind==='opfs'&&JSON.stringify(before)===JSON.stringify(state()))
  const page=transferPage(w,generation);let loc:NativeLocation
  if(kind==='app'){
   const id=nonce(),root=folder+'/'+id;check(!FileManager.existsSync(root));FileManager.createDirectorySync(root,true)
   const io=await nativeIO(root);loc={kind,id,epoch:0,pin:io.pin,digest:''};io.close()
  }else{const auth=hub();await auth.station();const f=await auth.create();loc={kind,id:f.id,epoch:f.epoch,digest:f.digest,pin:f.pin}}
  const next=await open(loc);check(next)
  try{
   const report=copy?await page.migrate(next.io,next.slot,cancel):await page.install(next.slot,{metadata:'{}',links:'{}',modes:''})
   return {loc,report}
  }finally{next.io.close()}
 }
 async function receive(w:WebViewController,before:Selector,id:string,epoch:number,digest:string){
  assertActive(generation);check(JSON.stringify(before)===JSON.stringify(state()));const auth=hub();await auth.station()
  const v=await auth.inspect(id);check(v.forMe&&!v.pending&&epoch>0&&epoch===v.epoch&&digest===v.digest)
  const {active}=before;check(active.kind!=='icloud'||active.id!==id||active.epoch<epoch)
  const f=v.accepted?await auth.recoverImport(id,epoch,digest):await auth.accept(id,epoch,digest)
  await transferPage(w,generation).importRights(f,v.accepted)
  await auth.recoverImport(id,epoch,digest)
  return commit(w,before,{kind:'icloud',id,epoch,digest,pin:f.pin})
 }
 async function send(w:WebViewController,before:Selector,to:string,resume=false){
  assertActive(generation);check(JSON.stringify(before)===JSON.stringify(state()));const v=before.active;check(v.kind==='icloud')
  const f=fence(v),auth=hub();check(/^[a-f0-9]{32}$/.test(to)&&to!==await auth.station())
  if(resume)return auth.resume(f,to)
  await transferPage(w,generation).exportRights(f)
  assertActive(generation);check(JSON.stringify(before)===JSON.stringify(state()));return auth.send(f,to)
 }
 return {state,open,stage,commit,hub,fence,send,receive,interrupted,completeFirst,async rollback(w:WebViewController,before:Selector){check(before.previous);return commit(w,before,before.previous)}}
}
