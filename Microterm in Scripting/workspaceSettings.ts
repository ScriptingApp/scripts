import {Script} from 'scripting'
import {LANG,t} from './i18n'
import {DATA_ROOT,DEFAULT_PORT,MicrotermSession} from './session'
import {current,assertActive,checkGeneration} from './generation'
import {workspaceLocation,type WorkspaceLocation} from './workspaceLocation'
import {workspaceFiles} from './workspaceFiles'
declare function fetch(url:string):Promise<{text():Promise<string>}>
const tr=(zh:string,en:string)=>LANG==='zh'?zh:en
const title=tr('工作区位置与交接','Workspace storage & handoff')
export const label=(v:WorkspaceLocation)=>v.kind==='opfs'?tr('本机 OPFS','Local OPFS'):v.kind==='app'?tr('本机 App Group','On device · App Group'):'iCloud · '+v.id.slice(0,8)+' / '+v.epoch
const confirm=(message:string)=>Dialog.confirm({title,message,confirmLabel:tr('继续','Continue'),cancelLabel:t('resourceCancel')})
const alert=(message:string)=>Dialog.alert({title,message,buttonLabel:t('done')})
async function code(message:string,value=''){
 const s=await Dialog.prompt({title,message,defaultValue:value,selectAll:true,confirmLabel:t('done'),cancelLabel:t('resourceCancel')});if(!s)return null
 const id=s.trim().toLowerCase();if(!/^[a-f0-9]{32}$/.test(id))throw Error(tr('请输入完整的 32 位标识。','Enter the full 32-character ID.'));return id
}
async function permission(){if(!(await Script.requestAccess(['fileSystem'])).includes('fileSystem'))throw Error(t('errFilePermission'))}
// Reserve the same origin as backup and normal boot. No runtime install or guest.
export async function withWorkspacePage<T>(fn:(w:WebViewController)=>Promise<T>){
 const port=DEFAULT_PORT,origin='http://127.0.0.1:'+port,g=current(),key=Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('')
 const w=new WebViewController({ephemeral:false});let job:NodeJob|undefined
 try{
  job=await Node.start('maintenance.mjs',{args:[JSON.stringify({port,key,mode:'workspace'})]})
  let ready=false;for(let i=0;i<50&&!ready;i++){
   try{ready=await(await fetch(origin+'/__ping')).text()===key.slice(0,12)}catch{}
   if(!ready)await new Promise(ok=>setTimeout(()=>ok(0),100))
  }
  if(!ready||!await w.loadURL(origin+'/maintenance')||!await w.callAsyncJavaScript(`return location.href===url&&crossOriginIsolated`,{url:origin+'/maintenance'}))throw Error(t('backupBusy'))
  assertActive(g);await checkGeneration(w,DATA_ROOT,g);return await fn(w)
 }finally{w.dispose();if(job)await job.stop()}
}
export async function storageUI(s:MicrotermSession){
 await permission()
 return s.offline(async()=>{
  const store=workspaceLocation(DATA_ROOT),before=store.state(),v=before.active
  const items:[string,string][]=[]
  if(v.kind==='opfs')items.push(['app',tr('复制到本机 App Group','Copy to App Group')],['cloud',tr('复制到新 iCloud 工作区','Copy to a new iCloud workspace')])
  if(before.previous)items.push(['back',tr('切回：','Return to: ')+label(before.previous)])
  if(v.kind==='icloud')items.push(['send',tr('交出写入权','Hand off write access')],['resume',tr('确认或继续上次交接','Confirm or resume last handoff')],['id',tr('查看工作区标识','Show workspace ID')])
  items.push(['station',tr('查看本机接收码','Show my receiver ID')],['accept',tr('接收共享工作区','Receive a workspace')])
  const i=await Dialog.actionSheet({title,message:label(v)+'\n'+tr('仅 /workspace 可共享。系统盘留在本机。切换后请重新打开脚本，原生模式使用冷启动。','Only /workspace is shared. System disks stay local. Reopen the script after switching. Native workspaces use cold boot.'),actions:items.map(([,label])=>({label}))})
  if(i==null||!items[i])return false
  const op=items[i][0]
  if(op==='station'||op==='id'){
   const id=op==='station'?await store.hub().station():v.kind==='icloud'?v.id:''
   await Dialog.prompt({title:items[i][1],defaultValue:id,selectAll:true,confirmLabel:t('done')});return false
  }
  return withWorkspacePage(async w=>{
   if(op==='app'||op==='cloud'){
    const has=await w.callAsyncJavaScript(`const t=await navigator.storage.getDirectory(),d=g?await t.getDirectoryHandle(g):t;try{await d.getDirectoryHandle('microterm-workspace');return 'copy'}catch(e){if(e.name==='NotFoundError')return 'empty';throw e}`,{g:current()})
    if(has!=='copy'&&has!=='empty')throw Error(t('backupState'))
    if(!await confirm(items[i][1]+'\n'+(has==='copy'?tr('复制并验证全部用户文件，保留原件。请勿同时编辑文件。','Copy and verify all project files. Originals stay in place. Do not edit during transfer.'):tr('没有找到旧工作区，将新建空工作区。','No previous workspace found. Create an empty one?'))))return false
    const {loc,report}=await store.stage(w,before,op==='app'?'app':'icloud',has==='copy')
    if(!await confirm(label(loc)+(report?`\n${report.files} files · ${report.bytes} B`:'')+'\n'+tr('切换到此副本？取消会保留未激活副本。','Switch to this copy? Cancel leaves it inactive.')))return false
    await store.commit(w,before,loc)
   }else if(op==='back'){
    if(!await confirm(items[i][1]+'\n'+tr('不会合并两边的修改。当前副本会保留。','Changes are not merged. The current copy is retained.')))return false
    await store.rollback(w,before)
   }else if(op==='accept'){
    const id=await code(tr('请输入发送方的工作区标识。','Enter the sender’s workspace ID.'),v.kind==='icloud'?v.id:'');if(!id)return false
    const a=store.hub();await a.station();const h=await a.inspect(id)
    if(!h.forMe||h.pending||h.epoch===0)throw Error(tr('尚未交给本机。请等待同步并核对接收码。','Not assigned to this device. Check the receiver ID and wait for sync.'))
    if(!await confirm(id+' / '+h.epoch+'\n'+tr('核验完整内容后切换，不会合并或覆盖当前文件。','Verify all content and switch without merging or overwriting current files.')))return false
    await store.receive(w,before,id,h.epoch,h.digest)
   }else{
    if(v.kind!=='icloud')throw Error(t('backupState'))
    const to=await code(tr('输入另一台设备显示的接收码。','Enter the receiver ID shown on the other device.'));if(!to)return false
    if(!await confirm(to+'\n'+tr('请核对目标。本机将停止写入，无法自动收回。接收设备需等待 iCloud 同步完成。','Check the recipient. This device stops writing and cannot reclaim access automatically. Wait for iCloud sync on the receiver.')))return false
    await store.send(w,before,to,op==='resume');await Dialog.prompt({title:tr('把此工作区标识提供给接收方','Give this workspace ID to the receiver'),defaultValue:v.id,selectAll:true,confirmLabel:t('done')})
   }
   await alert(tr('已完成。请重新打开 Microterm。','Done. Reopen Microterm.'));return true
  })
 })
}
// Do not hand a writable host directory to the generic mirror editor.
export async function browseNative(){
 await permission();const mount=await workspaceLocation(DATA_ROOT).open();if(!mount)throw Error(t('backupState'))
 const api=workspaceFiles(mount.io,()=>true);let dir='',offset=0
 try{for(;;){
  const entries=(await api.list(dir,0)).filter(e=>e.path!==dir),part=entries.slice(offset,offset+40),actions=part.map(e=>({label:(e.dir?'▸ ':'')+e.path.split('/').pop()}))
  if(dir)actions.push({label:'..'});if(offset>0)actions.push({label:'‹ '+tr('上一页','Previous')});if(entries.length>offset+40)actions.push({label:tr('下一页','Next')+' ›'})
  if(!actions.length){await alert(tr('空工作区','Empty workspace'));return}
  let n=await Dialog.actionSheet({title:'/workspace/'+dir,message:tr('只读预览 · 使用 Linux 或 Agent 编辑','Read only · Edit in Linux or with the Agent'),actions});if(n==null||n<0)return
  if(n<part.length){const e=part[n];if(e.dir){dir=e.path;offset=0;continue}const v=await api.read(e.path,{maxChars:2048});await alert(e.path+'\n'+v.data+(v.truncated?'…':''));continue}
  n-=part.length;if(dir&&n--===0){dir=dir.split('/').slice(0,-1).join('/');offset=0;continue}if(offset>0&&n===0)offset-=40;else offset+=40
 }}finally{mount.io.close()}
}
