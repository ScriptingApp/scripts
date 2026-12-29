import {Script} from 'scripting'
import {DATA_ROOT} from './session'
import {t} from './i18n'
import {freeMiB} from './diskSpace'
import {withWorkspacePage} from './workspaceSettings'
import {workspaceLocation} from './workspaceLocation'
import {transferPage} from './workspaceTransfer'
import {transferData,copyArchive} from './backup'
import {type Draft,type Snapshot,checkDraft,finishSetup,unchanged,text,recordIntent,pendingSetup,sameRecord} from './setupState'

async function inspect(w:WebViewController,b:Snapshot){
 const value=await w.callAsyncJavaScript(`const top=await navigator.storage.getDirectory(),root=g?await top.getDirectoryHandle(g):top;
 const has=async(dir,name)=>{try{return await dir.getDirectoryHandle(name)}catch(e){if(e.name==='NotFoundError')return null;throw e}};
 const d=await has(root,'microterm-disks'),ws=await has(root,'microterm-workspace');
 if(!ws&&await has(root,'.workspace-meta'))throw Error('Workspace metadata exists without the workspace');
 return JSON.stringify({copy:!!ws,disk:!!(d&&(await has(d,'debian-arm64-ios')||await has(d,'alpine-arm64-ios')))})`,{g:b.generation})
 const v=JSON.parse(String(value));if(typeof v.copy!=='boolean'||typeof v.disk!=='boolean')throw Error(t('backupState'))
 if(!v.copy&&(v.disk||b.live||b.damaged))throw Error(text('发现已有系统盘，但找不到原工作区。请先保留 OPFS 并检查数据。','A disk exists but the workspace is missing. Keep OPFS and inspect your data first.'))
 const page=transferPage(w,b.generation),entries=v.copy?await page.inventory():[]
 const bytes=entries.reduce((n,[,size])=>n+Math.max(size,0),0)
 if(!Number.isSafeInteger(bytes))throw Error(t('backupSpace'))
 return {copy:!!v.copy,disk:!!(v.disk||b.live),entries:entries.length,bytes,stamp:JSON.stringify([entries,await page.side()])}
}
async function backup(path:string){
 const name='Microterm-before-setup-'+Date.now()+'-'+Array.from(crypto.getRandomValues(new Uint8Array(6)),x=>x.toString(16).padStart(2,'0')).join('')+'.mtb'
 const file=DATA_ROOT+'/'+name,dest=path+'/'+name
 if(FileManager.existsSync(file)||FileManager.existsSync(dest))throw Error(t('backupState'))
 FileManager.createDirectorySync(DATA_ROOT,true)
 if(!await transferData('export',file,async()=>false))throw Error(t('backupState'))
 // Keep the local copy on an interrupted export. Never clean up a user-selected destination.
 await copyArchive(file,dest)
 try{await FileManager.remove(file)}catch{/* A verified backup already exists. */}
}
export async function recoverSetup(){
 const p=pendingSetup();if(!p)return true
 const store=workspaceLocation(DATA_ROOT,p.generation)
 if(!store.interrupted())return true
 const target=p.target
 if(p.before.ws.revision!==0||p.before.ws.active.kind!=='opfs'||target.kind==='opfs')throw Error(t('backupState'))
 if(!await Dialog.confirm({title:text('上次设置未完成','Interrupted setup'),message:text('继续激活已验证的工作区副本？不会再次复制或合并修改。','Finish selecting the verified copy? This does not copy again or merge changes.')+'\n'+target.kind+' · '+target.id.slice(0,8),confirmLabel:t('resourceNext'),cancelLabel:t('resourceCancel')}))return false
 if(!(await Script.requestAccess(['fileSystem'])).includes('fileSystem'))throw Error(t('errFilePermission'))
 await withWorkspacePage(async w=>{if(!sameRecord(pendingSetup(),p))throw Error(t('resourceChanged'));await store.completeFirst(w,target)})
 return true
}
export async function applySetup(b:Snapshot,d:Draft,progress:(s:string)=>void){
 checkDraft(b,d);unchanged(DATA_ROOT,b)
 if(!(await Script.requestAccess(['fileSystem'])).includes('fileSystem'))throw Error(t('errFilePermission'))
 const move=d.workspace!==b.draft.workspace
 if(!move){
  return withWorkspacePage(async()=>{unchanged(DATA_ROOT,b);recordIntent(b,d);finishSetup(DATA_ROOT,b,d);return true})
 }
 if(d.workspace==='icloud'&&!FileManager.isiCloudEnabled)throw Error(text('请先启用 iCloud。','Enable iCloud first.'))
 progress(text('正在检查原工作区','Checking workspace'))
 const prior=await withWorkspacePage(async w=>{unchanged(DATA_ROOT,b);return inspect(w,b)})
 const checkSpace=async()=>{if((await freeMiB())*1048576<prior.bytes+2048*1048576)throw Error(t('backupSpace'))}
 await checkSpace()
 const needsBackup=prior.disk&&prior.copy
 if(prior.copy){
  const note=needsBackup?text('先选择文件夹，保存未加密的 .mtb 备份。','Choose a folder for an unencrypted .mtb backup first.'):text('尚无可归档的系统盘，将保留原工作区作为回退副本。','No disk to archive. The original workspace stays available for rollback.')
  if(!await Dialog.confirm({title:text('复制现有工作区？','Copy existing workspace?'),message:`${prior.entries} ${text('项','items')} · ${prior.bytes} B → ${d.workspace==='app'?'App Group':'iCloud'}\n${note}\n`+text('请停止编辑。复制后将逐项验证，再切换到新副本。原件不会删除。','Stop editing. Each copy is verified before switching. Originals are kept.'),confirmLabel:needsBackup?t('backupExport'):t('resourceNext'),cancelLabel:t('resourceCancel')}))return false
 }
 if(needsBackup){
  const folder=await DocumentPicker.pickDirectory();if(!folder)return false
  unchanged(DATA_ROOT,b);progress(text('正在备份原数据','Backing up existing data'));await backup(folder)
 }
 progress(text('正在准备并验证工作区','Preparing and verifying workspace'))
 return withWorkspacePage(async w=>{
  unchanged(DATA_ROOT,b)
  if(JSON.stringify(await inspect(w,b))!==JSON.stringify(prior))throw Error(t('resourceChanged'))
  await checkSpace();unchanged(DATA_ROOT,b)
  const store=workspaceLocation(DATA_ROOT,b.generation)
  if(d.workspace==='opfs')throw Error(t('backupState'))
  const {loc}=await store.stage(w,b.ws,d.workspace,prior.copy)
  unchanged(DATA_ROOT,b)
  // On a new install there is no original OPFS workspace yet. Make the
  // empty rollback destination explicit, but never substitute for a missing source.
  if(!prior.copy){
   if(!sameRecord(await inspect(w,b),prior))throw Error(t('resourceChanged'))
   const ready=await w.callAsyncJavaScript(`const top=await navigator.storage.getDirectory(),root=g?await top.getDirectoryHandle(g):top;
    const d=await root.getDirectoryHandle('microterm-workspace',{create:true});for await(const name of d.keys())return false;return true`,{g:b.generation})
   if(ready!==true)throw Error(t('resourceChanged'))
  }
  unchanged(DATA_ROOT,b);recordIntent(b,d,loc);await store.commit(w,b.ws,loc)
  finishSetup(DATA_ROOT,b,d,loc);return true
 })
}
