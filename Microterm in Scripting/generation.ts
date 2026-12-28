// A single selector switches the whole data set. No moves between OPFS and
// native storage; the empty string always means the untouched pre-4.3 layout.
import {t} from './i18n'
const pointer='microterm.generation.v1'
export const validId=(x:unknown):x is string=>typeof x==='string'&&/^mt-data-[a-f0-9]{32}$/.test(x)
export type Selection={active:string,previous:string|null}
function check(v:unknown):asserts v {if(!v)throw Error(t('backupState'))}
export function selection():Selection{
  const s=Storage.get<Selection>(pointer)
  if(s===null&&!Storage.contains(pointer))return {active:'',previous:null}
  check(s&&typeof s==='object'&&(s.active===''||validId(s.active))&&(s.previous===''||s.previous===null||validId(s.previous))&&s.active!==s.previous)
  return s
}
export const current=()=>selection().active
export const scoped=(name:string,id=current())=>id?name+'.'+id:name
export const directory=(root:string,id=current())=>id?root+'/'+id:root
export function assertActive(id:string){check(current()===id)}
export async function checkGeneration(wv:WebViewController,root:string,id:string){
  if(!id)return
  check(validId(id))
  const base=directory(root,id)
  const record=JSON.parse(FileManager.readAsStringSync(base+'/restored.json'))
  check(record.generation===id&&Array.isArray(record.disks)&&record.disks.length>0)
  const paths:string[]=[]
  for(const [name] of record.disks){
    if(name==='native-v1'||name==='native-alpine-v1')check(FileManager.isFileSync(base+'/'+name+'/e0'))
    else{check(/^microterm-disks\/(debian|alpine)-arm64-ios$/.test(name));paths.push(name)}
  }
  check(await wv.callAsyncJavaScript(`const root=await(await navigator.storage.getDirectory()).getDirectoryHandle(id);
    for(const name of paths){const [base,pack]=name.split('/');const d=await(await root.getDirectoryHandle(base)).getDirectoryHandle(pack);await d.getFileHandle('e0')}
    return 'ok'`,{id,paths})==='ok')
}
export function prepareSettings(id:string,c:[string,number,number,number,number]){
  check(validId(id));const [pack,nativeGiB,ramMiB,retainedGiB]=c
  const r=scoped('microterm.resources.v1',id),p=scoped('microterm.distro.v1',id)
  const value={nativeGiB,ramMiB,...(retainedGiB?{retainedGiB}:{})}
  check(!Storage.contains(p)&&!Storage.contains(r)&&Storage.set(p,pack)&&Storage.get<string>(p)===pack&&Storage.set(r,value))
  const s=Storage.get<typeof value>(r)
  check(s&&s.nativeGiB===nativeGiB&&s.ramMiB===ramMiB&&s.retainedGiB===value.retainedGiB)
}
export function switchData(before:Selection,id:string){
  const s=selection()
  check(before.active===s.active&&before.previous===s.previous&&id!==s.active&&(validId(id)||id===''&&s.previous===''))
  if(id)check(Storage.contains(scoped('microterm.distro.v1',id))&&Storage.contains(scoped('microterm.resources.v1',id)))
  const next={active:id,previous:s.active}
  try{
    check(Storage.set(pointer,next));const read=selection();check(read.active===id&&read.previous===s.active)
  }catch(e){
    try{check(Storage.set(pointer,s));assertActive(s.active)}catch{throw Error(t('backupState'))}
    throw e
  }
}
