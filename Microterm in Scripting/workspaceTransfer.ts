import {nativeIO,portableIO,sharedIO} from './workspaceIO'
import {portableSidecar,workspaceSlot,type WorkspaceSidecar} from './workspacePortable'
import type {WorkspaceFence} from './workspaceAuthority'
import {workspaceFiles} from './workspaceFiles'
import {validId} from './generation'
import {textToB64} from './sandbox'
type IO=Awaited<ReturnType<typeof nativeIO>>
type Entry=[string,number,number]
const ensure=(b:unknown)=>{if(!b)throw Error('Workspace verification failed')}
const sideNames={metadata:'metadata.json',links:'symlinks.json',modes:'workspace-mode-v1.txt'}
const keys=Object.keys(sideNames) as (keyof WorkspaceSidecar)[]
const helpers=`
const top=await navigator.storage.getDirectory(),root=generation?await top.getDirectoryHandle(generation):top;
const get=async(d,n)=>{try{return await d.getDirectoryHandle(n)}catch(e){if(e.name!=='NotFoundError')throw e;return null}};
const read=async(d,n,def)=>{if(d)try{const f=await(await d.getFileHandle(n)).getFile();if(f.size>33554432)throw Error('Metadata too large');return new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())}catch(e){if(e.name!=='NotFoundError')throw e}if(def!==null)return def;throw Error('Metadata missing')};
`
// Only used in the exclusive maintenance page, never the running guest page.
export function transferPage(w:WebViewController,generation:string){
 if(generation&&!validId(generation))throw Error('Bad generation')
 const page=(body:string,args:Record<string,any>={})=>w.callAsyncJavaScript(helpers+body,{generation,...args}) as Promise<any>
 async function side(slot=''):Promise<WorkspaceSidecar>{
  if(slot&&!/^mtws-[a-f0-9]{32}-[0-9]+$/.test(slot))throw Error('Bad slot')
  const v=await page(`const ws=slot?null:await get(root,'microterm-workspace'),topMeta=await get(root,slot||'.workspace-meta'),legacy=ws?await get(ws,'.workspace-meta'):null,meta=topMeta||legacy;
  if(legacy&&topMeta){for await(const n of legacy.keys())if(!['metadata.json','symlinks.json'].includes(n))throw Error('Unsupported legacy sidecar');for(const n of ['metadata.json','symlinks.json'])if(await read(legacy,n,'{}')!==await read(topMeta,n,'{}'))throw Error('Conflicting workspace metadata')} 
  const tiny=slot?meta:ws;const modes=tiny?await get(tiny,'.tinyarm-9p-meta'):null;
  if(modes)for await(const n of modes.keys())if(n!=='workspace-mode-v1.txt')throw Error('Unsupported mode record');
  if(meta)for await(const n of meta.keys())if(!['metadata.json','symlinks.json',...(slot?['.tinyarm-9p-meta']:[])].includes(n))throw Error('Unsupported sidecar');
  return {metadata:await read(meta,'metadata.json',slot?null:'{}'),links:await read(meta,'symlinks.json',slot?null:'{}'),modes:await read(modes,'workspace-mode-v1.txt','')}`,{slot});return portableSidecar(v,true)
 }
 async function install(slot:string,portable:WorkspaceSidecar,resume=false){
  ensure(/^mtws-[a-f0-9]{32}-[0-9]+$/.test(slot));const input=portableSidecar(portable,false)
  const stored=await page(`if(!resume&&await get(root,slot))throw Error('Metadata slot exists');const d=await root.getDirectoryHandle(slot,{create:true});
  const save=async(dir,n,txt)=>{if(resume){try{const f=await(await dir.getFileHandle(n)).getFile();if(f.size){if(await read(dir,n,null)!==txt)throw Error('Conflicting workspace metadata');return}}catch(e){if(e.name!=='NotFoundError')throw e}}const h=await dir.getFileHandle(n,{create:true}),s=await h.createWritable();try{await s.write(txt);await s.close()}catch(e){try{await s.abort()}catch{}throw e}if(await read(dir,n,null)!==txt)throw Error('Metadata verification failed')};
  await save(d,'metadata.json',input.metadata);await save(d,'symlinks.json',input.links);await save(await d.getDirectoryHandle('.tinyarm-9p-meta',{create:true}),'workspace-mode-v1.txt',input.modes);return true`,{slot,input,resume});ensure(stored);ensure(JSON.stringify(await side(slot))===JSON.stringify(input))
 }
 async function inventory():Promise<Entry[]>{return await page(`const ws=await root.getDirectoryHandle('microterm-workspace'),items=[];
 async function walk(d,p,level){if(level>64)throw Error('Workspace too deep');const names=[];for await(const n of d.keys())names.push(n);names.sort();const seen=new Set();
 for(const n of names){if(!level&&['.microterm-sbx','.microterm-sbx-alpine','.tinyarm-9p-meta','.workspace-meta'].includes(n)){await d.getDirectoryHandle(n);continue}
 const k=n.normalize('NFC').toLowerCase();if(seen.has(k)||k.startsWith('.mt-write-')||n.trim()!==n||n.includes('\\\\')||n.includes('\\n')||n.includes('\\r')||k.endsWith('.icloud')||items.length>=200000)throw Error('Unsafe workspace entry');seen.add(k);
 const path=p+n;let sub;try{sub=await d.getDirectoryHandle(n)}catch(e){if(e.name!=='TypeMismatchError')throw e}
 if(sub){items.push([path,-1,0]);await walk(sub,path+'/',level+1)}else{const f=await(await d.getFileHandle(n)).getFile();items.push([path,f.size,f.lastModified])}}
 }await walk(ws,'',0);return items`)}
 async function chunk(path:string,at:number,len:number,size:number,mtime:number):Promise<string>{return await page(`const names=path.split('/');const n=names.pop();let dir=await root.getDirectoryHandle('microterm-workspace');for(const seg of names)dir=await dir.getDirectoryHandle(seg);
 const f=await(await dir.getFileHandle(n)).getFile();if(f.size!==size||f.lastModified!==mtime)throw Error('Source changed');const b=new Uint8Array(await f.slice(at,at+len).arrayBuffer());if(b.length!==len)throw Error('Short read');return btoa(String.fromCharCode(...b))`,{path,at,len,size,mtime})}
 async function migrate(io:IO,slot:string,cancelled=()=>false){
  const check=()=>{if(cancelled())throw Error('Cancelled')};check();const src=await inventory(),portable=await side(),links=Object.keys(JSON.parse(portable.links))
  ensure(!(await io.call({op:'list',path:''})).entries.length)
  const seen=new Set(src.map(([n])=>n.normalize('NFC').toLowerCase()));for(const link of links)ensure(!seen.has(link.normalize('NFC').toLowerCase()))
  let bytes=0,files=0,dirs=0
  for(const [path,size,mtime] of src){check();const s=await io.call({op:size<0?'directory':'file',path,create:true,exclusive:true});if(size<0){dirs++;continue}
   let version=s.mtime
   for(let at=0;at<size;at+=24576){check();const len=Math.min(24576,size-at),data=await chunk(path,at,len,size,mtime);const next=await io.call({op:'write',path,id:s.id,at,size:len,data,expectedMtime:version});ensure(next.size===at+len);version=next.mtime}
   await io.call({op:'flush',path,id:s.id,expectedMtime:version});files++;bytes+=size
  }
  // Second pass compares independent OPFS reads to independently opened native files.
  const items=await workspaceFiles(io,()=>!cancelled()).list('',64);ensure(items.length===src.length)
  const index=new Map(items.map(x=>[x.path,x]));for(const [path,size,mtime] of src){check();const entry=index.get(path);ensure(entry&&entry.dir===(size<0));if(size<0)continue
   const f=await io.call({op:'stat',path});ensure(f.size===size)
   for(let at=0;at<size;at+=24576){check();const len=Math.min(24576,size-at);const read=await io.call({op:'read',path,id:f.id,expectedMtime:f.mtime,at,size:len});ensure(read.size===len&&read.data===await chunk(path,at,len,size,mtime))}
  }
  check();ensure(JSON.stringify(src)===JSON.stringify(await inventory())&&JSON.stringify(portable)===JSON.stringify(await side()));await install(slot,portable);check();return {files,dirs,bytes,links:links.length}
 }
 async function checkLinks(f:WorkspaceFence,side:WorkspaceSidecar){
  const links=Object.keys(JSON.parse(side.links));if(!links.length)return
  const tree=await sharedIO(f)
  try{for(const path of links){
   try{await tree.call({op:'stat',path})}catch(e:any){if(e.message==='NotFoundError')continue;throw e}
   throw Error('Workspace link conflicts with a file')
  }}finally{tree.close()}
 }
 async function exportRights(f:WorkspaceFence){
  const input=await side(workspaceSlot(f.id,f.epoch));await checkLinks(f,input)
  const io=await portableIO(f),api=workspaceFiles(io,()=>true)
  try{for(const k of keys){const data=input[k];await api.write(sideNames[k],data);const back=await api.read(sideNames[k],{encoding:'base64',maxChars:16777216});ensure(!back.truncated&&back.data===textToB64(data))}}finally{io.close()}
 }
 async function importRights(f:WorkspaceFence,resume=false){
  const io=await portableIO(f),api=workspaceFiles(io,()=>true),input:WorkspaceSidecar={metadata:'',links:'',modes:''}
  try{for(const k of keys){const v=await api.read(sideNames[k],{maxChars:16777216});ensure(!v.truncated);input[k]=v.data}}finally{io.close()}
  const valid=portableSidecar(input,false);ensure(JSON.stringify(valid)===JSON.stringify(input));await checkLinks(f,valid);await install(workspaceSlot(f.id,f.epoch),valid,resume)
 }
 return {side,install,migrate,inventory,exportRights,importRights}
}
