import {current, scoped} from './generation'
import { ensureAlpine } from './alpine'
import { t } from './i18n'
import { freeMiB } from './diskSpace'
export const ALPINE='alpine-arm64-ios',DEBIAN='debian-arm64-ios'
const baseKey='microterm.distro.v1'
export function selectedPack(){
 const pack=Storage.get<string>(scoped(baseKey))
 if(!current()&&pack===null&&!Storage.contains(scoped(baseKey)))return DEBIAN
 if(pack===ALPINE||pack===DEBIAN)return pack
 throw Error(t('distroInvalid'))
}
export function packName(pack:string){return pack===ALPINE?'Alpine 3.25':'Debian Trixie'}
let selecting=false
export async function choosePack(site:string,pack:string,progress:(s:string)=>void){
 if(selecting)throw Error(t('vmStarting'))
 if(pack!==ALPINE&&pack!==DEBIAN)throw Error(t('distroInvalid'))
 selecting=true
 try{
  const install=pack===ALPINE&&!FileManager.existsSync(site+'/packs/'+pack+'/manifest.json')
  const confirm=await Dialog.confirm({title:t('distroSelect',{name:packName(pack)}),message:(install?t('distroDownload')+'\n':'')+t('distroNote'),confirmLabel:t('resourceSave'),cancelLabel:t('resourceCancel')})
  if(!confirm)return false
  if(pack===ALPINE){
   if(install&&(await freeMiB())<2048)throw Error(t('distroSpace'))
   await ensureAlpine(site,progress)
  }
  if(!Storage.set(scoped(baseKey),pack)||selectedPack()!==pack)throw Error(t('resourceSaveError'))
  return true
 }finally{selecting=false}
}
