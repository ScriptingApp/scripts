import {current,scoped,directory,assertActive} from './generation'
import {selectedPack,DEBIAN,ALPINE} from './distro'
import {nativeFloor,resourceSettings,validNativeSize,RAM_OPTIONS,saveResources} from './resources'
import {workspaceLocation,type WorkspaceLocation} from './workspaceLocation'
import {LANG,t} from './i18n'

// Keep in sync with script.json. The receipt is local to this data generation.
export const SETUP_VERSION='4.6.0'
const receipt='microterm.setup.v1',diskKey='microterm.resources.v1',packKey='microterm.distro.v1'
export type Draft={pack:string;ramMiB:number;nativeGiB:number;workspace:WorkspaceLocation['kind']}
export const text=(zh:string,en:string)=>LANG==='zh'?zh:en
export function blockedSetup(){
 return {ok:false,started:false,booted:false,setupRequired:true,version:SETUP_VERSION,code:'setup_required',state:'not_submitted',submitted:false,commandOk:false,resultError:'setup_required',error:text('请先在 Scripting 中打开 Microterm，确认本版设置。','Open Microterm in Scripting and confirm this version’s settings first.')}
}
export function setupReady(){
 const g=current(),key=scoped(receipt,g)
 if(!Storage.contains(key))return false
 const saved=Storage.get<{version:string;generation:string}>(key)
 if(saved?.version!==SETUP_VERSION||saved.generation!==g)return false
 if(!Storage.contains(scoped(diskKey,g))||!Storage.contains(scoped(packKey,g)))throw Error(t('resourceReadError'))
 resourceSettings();selectedPack();assertActive(g);return true
}
export function requireSetup(){if(!setupReady())throw Error('setup_required')}
export function manualSetup(source:string,params:Record<string,unknown>){return source==='other'&&Object.keys(params).length===0}
// Never infer a smaller native target from a stale preference. This is a
// conservative UI floor only; the native store independently verifies journals.
function volumeFloor(base:string){
 let max=0,damaged=false
 for(const dir of ['native-v1','native-alpine-v1']){
  const root=base+'/'+dir;if(!FileManager.existsSync(root))continue
  let cap=0
  for(const n of [0,1]){
   const p=root+'/volume.'+n
   try{
    if(!FileManager.isFileSync(p)||Number(FileManager.statSync(p).size)>131072)continue
    const v=JSON.parse(FileManager.readAsStringSync(p))[1],size=v.cap/1073741824
    if(v.v===1&&validNativeSize(size))cap=Math.max(cap,size)
   }catch{/* One unreadable slot is tolerated by the disk store. */}
  }
  if(!cap)damaged=true
  max=Math.max(max,cap)
 }
 return {live:max,damaged}
}
export function setupSnapshot(root:string){
 const generation=current(),base=directory(root,generation),profile=base+'/device.json'
 const r=resourceSettings(),pack=selectedPack(),ws=workspaceLocation(root,generation).state()
 const profilePresent=FileManager.existsSync(profile),{live,damaged}=volumeFloor(base)
 let legacy=false
 if(profilePresent&&!r.ramMiB){
  const v=JSON.parse(FileManager.readAsStringSync(profile));if(!v||typeof v!=='object'||Array.isArray(v))throw Error(t('resourceReadError'))
  legacy=v.ramMiB===2560
 }
 const upgrade=!!(generation||live||profilePresent||ws.revision||FileManager.existsSync(root+'/site')||[packKey,diskKey,receipt].some(k=>Storage.contains(scoped(k,generation))))
 const floor=nativeFloor(r,live)
 const draft:Draft={pack,nativeGiB:r.nativeGiB,ramMiB:r.ramMiB,workspace:ws.active.kind}
 const saved={nativeGiB:r.nativeGiB,ramMiB:r.ramMiB,...(r.retainedGiB?{retainedGiB:r.retainedGiB}:{})}
 assertActive(generation)
 return {generation,ws,draft,upgrade:upgrade||damaged,floor,live,legacy,saved,damaged}
}
export type Snapshot=ReturnType<typeof setupSnapshot>
export function checkDraft(b:Snapshot,d:Draft){
 if(d.pack!==DEBIAN&&d.pack!==ALPINE)throw Error(t('distroInvalid'))
 if(!RAM_OPTIONS.some(n=>n===d.ramMiB))throw Error(t('resourceReadError'))
 if(b.damaged&&d.nativeGiB&&(d.nativeGiB!==b.saved.nativeGiB||d.pack!==b.draft.pack))throw Error(t('resourceReadError'))
 if(d.nativeGiB!==0&&!validNativeSize(d.nativeGiB))throw Error(t('diskRange'))
 if(d.nativeGiB&&d.nativeGiB!==b.saved.nativeGiB&&d.nativeGiB<b.floor)throw Error(t('nativeMinimum',{size:b.floor}))
 if(d.workspace!==b.ws.active.kind&&(b.ws.active.kind!=='opfs'||!['app','icloud'].includes(d.workspace)))throw Error(t('backupState'))
}
// Storage may reorder dictionary keys. Match every field but not key order.
export function sameRecord(a:unknown,b:unknown){
 const stable=(v:unknown)=>JSON.stringify(v,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.keys(item).sort().map(k=>[k,item[k]])):item)
 return stable(a)===stable(b)
}
export function unchanged(root:string,b:Snapshot){
 assertActive(b.generation)
 if(setupReady()||!sameRecord(setupSnapshot(root),b))throw Error(t('resourceChanged'))
}
type Pending={pending:string;generation:string;before:Snapshot;draft:Draft;target:WorkspaceLocation}
export function pendingSetup(){
 const g=current(),r=Storage.get<Pending>(scoped(receipt,g))
 if(!r?.pending)return null
 if(r.generation!==g||r.before.generation!==g||r.target.kind!==r.draft.workspace)throw Error(t('backupState'))
 checkDraft(r.before,r.draft);return r
}
export function recordIntent(b:Snapshot,d:Draft,target:WorkspaceLocation=b.ws.active){
 assertActive(b.generation);checkDraft(b,d)
 const v:Pending={pending:SETUP_VERSION,generation:b.generation,before:b,draft:d,target}
 const key=scoped(receipt,b.generation)
 if(!Storage.set(key,v)||!sameRecord(pendingSetup(),v))throw Error(t('resourceSaveError'))
}
// Call only inside the offline lease. Recheck all inputs after any async work.
// Existing 4.x keys remain authoritative; the receipt is always written last.
export function finishSetup(root:string,b:Snapshot,d:Draft,activated?:WorkspaceLocation){
 checkDraft(b,d);assertActive(b.generation)
 const ws=workspaceLocation(root,b.generation).state(),expected=activated?{revision:b.ws.revision+1,active:activated,previous:b.ws.active}:b.ws
 if(setupReady()||ws.active.kind!==d.workspace||!sameRecord(ws,expected)||selectedPack()!==b.draft.pack)throw Error(t('resourceChanged'))
 // Keeping a smaller configured target must not grow the other distro's disk.
 saveResources(b.saved,d,d.nativeGiB&&d.nativeGiB===b.saved.nativeGiB?0:b.live)
 if(!Storage.set(scoped(packKey,b.generation),d.pack)||selectedPack()!==d.pack)throw Error(t('resourceSaveError'))
 assertActive(b.generation)
 if(!Storage.set(scoped(receipt,b.generation),{version:SETUP_VERSION,generation:b.generation})||!setupReady())throw Error(t('resourceSaveError'))
}
