import type {nativeIO} from './workspaceIO'
import {textToB64,b64ToText} from './sandbox'
type IO=Awaited<ReturnType<typeof nativeIO>>
const reserved=/^(?:\.microterm-sbx(?:-alpine)?|\.workspace-meta|\.tinyarm-9p-meta|\.mt-write-.*)$/i
function pathOf(raw:string,root=false){
 if(typeof raw!=='string'||raw.length>2048)throw Error('Invalid path')
 const path=raw.replace(/^\/workspace(?:\/|$)/,'')
 if(!path&&root)return ''
 const parts=path.split('/')
 if(parts.length>64||parts.some(n=>!n||n==='.'||n==='..'||n!==n.trim()||reserved.test(n)||/[\\\0\r\n]/.test(n)||/\.icloud$/i.test(n)))throw Error('Invalid workspace path')
 return path
}
export function workspaceFiles(io:IO,alive:()=>boolean){
 const call=(q:any)=>{if(!alive())throw Error('InvalidStateError');return io.call(q)}
 async function lookup(path:string){try{return await call({op:'stat',path})}catch(e:any){if(e.message==='NotFoundError')return null;throw e}}
 async function read(raw:string,opts:{encoding?:'text'|'base64',maxChars?:number}={}){
  const path=pathOf(raw),s=await call({op:'stat',path}),max=Number(opts.maxChars||20000)
  if(s.kind!=='file'||!Number.isSafeInteger(max)||max<1||max>16777216)throw Error('Invalid read')
  const limit=Math.min(s.size,opts.encoding==='base64'?Math.ceil(max/4)*3:4*max+4)
  let b64=''
  for(let at=0;at<limit;at+=24576){const size=Math.min(24576,limit-at),v=await call({op:'read',path,id:s.id,expectedMtime:s.mtime,at,size});if(v.size!==size||v.data.length!==Math.ceil(size/3)*4)throw Error('Short workspace read');b64+=v.data}
  await call({op:'stat',path,id:s.id,expectedMtime:s.mtime})
  const data=opts.encoding==='base64'?b64:b64ToText(b64)
  return {data:data.slice(0,max),truncated:limit<s.size||data.length>max}
 }
 async function write(raw:string,data:string,encoding:'text'|'base64'='text'){
  const path=pathOf(raw),b64=encoding==='base64'?data:textToB64(data)
  if(b64.length>24*1024*1024||b64.length%4!==0||!/^[a-zA-Z0-9+/]*={0,2}$/.test(b64))throw Error('Invalid workspace payload')
  const parts=path.split('/');parts.pop();let dir=''
  for(const n of parts){dir+=n;await call({op:'directory',path:dir,create:true});dir+='/'}
  const dest=await lookup(path);if(dest&&dest.kind!=='file')throw Error('TypeMismatchError')
  const tmp=dir+'.mt-write-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
  const stage=await call({op:'file',path:tmp,create:true,exclusive:true});let at=0,mtime=stage.mtime
  try{
  for(let i=0;i<b64.length;i+=32768){
   const chunk=b64.slice(i,i+32768),size=chunk.length*3/4-(chunk.endsWith('==')?2:chunk.endsWith('=')?1:0)
   const v=await call({op:'write',path:tmp,id:stage.id,at,size,data:chunk,expectedMtime:mtime});at+=size;mtime=v.mtime;if(v.size!==at)throw Error('Short workspace write')
  }
  const verify=await call({op:'flush',path:tmp,id:stage.id,expectedMtime:mtime});if(verify.size!==at)throw Error('Short workspace write')
  await call({op:'rename',path:tmp,id:stage.id,expectedMtime:mtime,to:path,target:dest?.id??null,version:dest?.mtime??null})
  return b64.length
  }catch(e:any){
   if(!['WorkspaceUnknown','WorkspaceUnavailable','TimeoutError','InvalidStateError'].includes(e.message)){
    try{await call({op:'remove',path:tmp,id:stage.id,expectedMtime:mtime})}catch{}
   }
   throw e
  }
 }
 async function list(raw='',depth=2){
  const prefix=pathOf(raw,true);if(!Number.isSafeInteger(depth)||depth<0||depth>64)throw Error('Invalid depth')
  const out:{path:string;dir:boolean;size?:number;mtime?:number}[]=[]
  function add(path:string,s:any){if(out.length>=50000)throw Error('Workspace list too large');out.push(s.kind==='directory'?{path,dir:true}:{path,dir:false,size:s.size,mtime:Math.floor(Number(s.mtime)/1e6)})}
  async function walk(path:string,level:number){
   let start=0,stamp=''
   do{
    const page=await call({op:'list',path,start,stamp});stamp=page.stamp
    for(const [n,v] of page.entries){if(/^\.mt-write-[a-f0-9]{32}$/.test(n))continue;if(reserved.test(n))throw Error('Workspace requires review');const p=path?path+'/'+n:n;add(p,v);if(v.kind==='directory'&&level>0)await walk(p,level-1)}
    if(!page.more)return
    if(!page.entries.length)throw Error('Incomplete listing');start+=page.entries.length
   }while(true)
  }
  if(prefix){const s=await lookup(prefix);if(!s)return [];add(prefix,s);if(s.kind!=='directory')return out}
  await walk(prefix,depth);return out
 }
 async function remove(raw:string){const path=pathOf(raw),s=await lookup(path);if(!s)return 'missing';await call({op:'remove',path,id:s.id,expectedMtime:s.mtime});return 'ok'}
 return {read,write,list,remove}
}
