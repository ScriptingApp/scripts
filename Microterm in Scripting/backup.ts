import {Script} from 'scripting'
import {archiveWorkspace} from './workspaceArchive'
import {transferPage} from './workspaceTransfer'
import {workspaceLocation} from './workspaceLocation'
import {freeMiB} from './diskSpace'
import {selection,directory,assertActive,checkGeneration,prepareSettings,switchData} from './generation'
import {resourceSettings} from './resources'
import {selectedPack,packName} from './distro'
import {t} from './i18n'
import {DATA_ROOT,DEFAULT_PORT,MicrotermSession} from './session'

declare function fetch(input:string):Promise<{text():Promise<string>}>
export type BackupMode='export'|'restore'|'rollback'
type Config=[string,number,number,number,number]
type Report={disks:[string,number][],id:string,config:Config,size:number,bytes:number}
const nonce=(n:number)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,'0')).join('')
const delay=(n:number)=>new Promise(resolve=>setTimeout(()=>resolve(1),n))
const MiB=1048576
function needed(v:unknown):asserts v {if(!v)throw Error(t('backupState'))}
function describe(info:Report){
  const [pack,native]=info.config
  const names=info.disks.map(([p,n])=>(p.includes('alpine')?'Alpine':'Debian')+' · '+(p.startsWith('native')?'Native':'OPFS')+' · '+n/MiB/1024+' GiB')
  const selected=native?(pack.startsWith('alpine')?'native-alpine-v1':'native-v1'):'microterm-disks/'+pack
  return [packName(pack)+' / '+(native?'Native':'OPFS'),...names,Math.ceil(info.size/MiB)+' MiB',...(info.disks.some(([p])=>p===selected)?[]:[t('backupUninitialized')])].join('\n')
}
async function budget(){const free=await freeMiB();if(free<=1536)throw Error(t('backupSpace'));return Math.floor((free-1536)*MiB)}
function config(base:string):Config{
  const s=resourceSettings(),profile=base+'/device.json'
  const legacy=!s.ramMiB&&FileManager.existsSync(profile)&&JSON.parse(FileManager.readAsStringSync(profile)).ramMiB===2560
  return [selectedPack(),s.nativeGiB,legacy?2560:s.ramMiB,s.retainedGiB||0,Date.now()]
}
// The fixed port is held even while the final confirmation is displayed. The
// VM listener reserves this port for custom origins too. No VM is started here.
export async function transferData(mode:BackupMode,file:string,confirm:(summary:string)=>Promise<boolean>){
  const before=selection(),source=before.active,base=directory(DATA_ROOT,source)
  if(mode==='rollback'&&before.previous===null)throw Error(t('backupNone'))
  const target=mode==='rollback'?before.previous!:'mt-data-'+nonce(16),stage=directory(DATA_ROOT,target)
  const port=DEFAULT_PORT,origin='http://127.0.0.1:'+port,key=nonce(24)
  const opts={port,key,base,mode:mode==='export'?'export':'restore',file,config:mode==='export'?config(base):null,budget:mode==='rollback'?0:await budget(),stage}
  const w=new WebViewController()
  let job:NodeJob|undefined
  const selected=workspaceLocation(DATA_ROOT,mode==='rollback'?target:source)
  let mount:Awaited<ReturnType<typeof selected.open>>
  try{
    job=await Node.start('maintenance.mjs',{args:[JSON.stringify(opts)]})
    let ready=false
    for(let i=0;i<45&&!ready;i++){
      try{ready=await (await fetch(origin+'/__ping')).text()===key.slice(0,12)}catch{}
      if(!ready)await delay(100)
    }
    if(!ready)throw Error(t('backupBusy'))
    assertActive(source)
    // Only resolve the selected tree after taking the same lock as the VM.
    mount=mode==='restore'?undefined:await selected.open()
    const prepare=mount&&mode==='export'?await archiveWorkspace(w,origin,source,mount.slot,mount.io):null
    needed(await w.loadURL(origin+'/maintenance'))
    needed(await w.callAsyncJavaScript(`return location.href===expected&&crossOriginIsolated&&typeof window.backup==='function'?'ready':'error'`,{expected:origin+'/maintenance'})==='ready')
    if(mode==='rollback'){
      await checkGeneration(w,DATA_ROOT,target)
      if(!await confirm(t('backupBackNote')))return null
      if(mount){await mount.io.call({op:'stat',path:''});await transferPage(w,target).side(mount.slot)}
      switchData(before,target);return t('backupSwitched')
    }
    if(mode==='export')await checkGeneration(w,DATA_ROOT,source)
    const side=prepare?await prepare():null
    const raw=await w.callAsyncJavaScript(`return JSON.stringify(await window.backup(key,mode,source,target,side))`,{key,mode,source,target,side})
    const info:Report=JSON.parse(String(raw))
    needed(info&&Array.isArray(info.disks)&&info.disks.length&&/^[0-9a-f]{64}$/.test(info.id))
    const summary=describe(info)
    if(mode==='export')return summary
    // Both stores are now staged, but invisible to every normal boot.
    FileManager.writeAsStringSync(stage+'/restored.json',JSON.stringify({generation:target,id:info.id,disks:info.disks}))
    await checkGeneration(w,DATA_ROOT,target)
    if(!await confirm(summary+'\n\n'+t('backupSwitchNote')))return null
    prepareSettings(target,info.config)
    switchData(before,target)
    return t('backupSwitched')
  }finally{mount?.io.close();w.dispose();if(job)await job.stop()}
}
// A directory is intentional: Scripting's Node file descriptors buffer the
// complete open file. Copy only fixed-size numbered parts, footer part last.
export async function copyArchive(from:string,to:string){
  needed(FileManager.isDirectorySync(from)&&!FileManager.existsSync(to))
  const list=FileManager.readDirectorySync(from).map(s=>s.split('/').pop()||'').filter(n=>n!=='.DS_Store').sort()
  needed(list.length>0&&list.length<=600000)
  let bytes=0
  for(let i=0;i<list.length;i++){
    const part=from+'/'+list[i]
    needed(list[i]==='part-'+String(i).padStart(6,'0')&&FileManager.isFileSync(part))
    const n=Number(FileManager.statSync(part).size)
    needed(Number.isSafeInteger(n)&&n>0&&n<=2*MiB&&(i===list.length-1||n===2*MiB));bytes+=n
  }
  if(bytes>await budget())throw Error(t('backupSpace'))
  FileManager.createDirectorySync(to,true)
  for(const name of list){
    const src=from+'/'+name,dst=to+'/'+name
    needed(!FileManager.existsSync(dst))
    await FileManager.copyFile(src,dst)
    const a=await FileManager.readAsBytes(src),b=await FileManager.readAsBytes(dst)
    needed(a.length===b.length&&a.length<=2*MiB)
    for(let i=0;i<a.length;i++)if(a[i]!==b[i])throw Error(t('backupState'))
  }
  return bytes
}
export async function backupUI(session:MicrotermSession,mode:BackupMode){
  return session.offline(async()=>{
    const title=t(mode==='export'?'backupExport':mode==='restore'?'backupRestore':'backupBack')
    if(!(await Script.requestAccess(['fileSystem'])).includes('fileSystem'))throw Error(t('errFilePermission'))
    const confirm=async(message:string)=>!!await Dialog.confirm({title,message,confirmLabel:t('backupSwitch'),cancelLabel:t('resourceCancel')})
    let result:string|null=null
    if(mode==='rollback')result=await transferData(mode,'',confirm)
    else{
      const exporting=mode==='export'
      if(!await Dialog.confirm({title,message:t(exporting?'backupPlain':'backupTrust'),confirmLabel:title,cancelLabel:t('resourceCancel')}))return
      const path=await DocumentPicker.pickDirectory()
      if(!path)return
      const fileName='Microterm-'+Date.now()+'-'+nonce(5)+'.mtb'
      const file=DATA_ROOT+'/'+fileName
      FileManager.createDirectorySync(DATA_ROOT,true)
      needed(!FileManager.existsSync(file))
      try{
        if(!exporting)await copyArchive(path,file)
        result=await transferData(mode,file,confirm)
        if(exporting&&result){
          const dest=path+'/'+fileName
          needed(!FileManager.existsSync(dest))
          await copyArchive(file,dest)
          result=fileName+'\n'+result
        }
      }finally{if(FileManager.isDirectorySync(file))await FileManager.remove(file)}
    }
    if(result)await Dialog.alert({message:result,buttonLabel:t('done')})
  })
}
