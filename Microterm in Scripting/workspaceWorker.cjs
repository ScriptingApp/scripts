// Attached only when the native workspace is selected. No HTTP file endpoint.
function mount(){
 const reserved=p=>['.microterm-sbx','.microterm-sbx-alpine','.tinyarm-9p-meta'].find(n=>n===p.split('/')[0])||''
 const join=(p,n)=>{if(!n||n.includes('/')||n==='.'||n==='..')throw Error('NotAllowedError');return p?p+'/'+n:n}
 let failed=false
 function rpc(op,path,opts={}){
  if(failed)throw Error('InvalidStateError')
  const sab=new SharedArrayBuffer(65540),flag=new Int32Array(sab,0,1)
  self.postMessage({type:'mt:ws',sab,request:{op,path,...opts,until:Date.now()+12000}})
  Atomics.wait(flag,0,0,18000);const n=Atomics.load(flag,0)
  if(n<1||n>65536){failed=true;throw Error('IOError')}
  const r=JSON.parse(new TextDecoder().decode(new Uint8Array(sab,4,n).slice()))
  if(r.error)throw Error(r.error);return r
 }
 function file(path,info){
  let version=info.mtime
  const id=info.id,call=(op,opts)=>{const ret=rpc(op,path,{id,expectedMtime:version,...opts});if(ret.mtime!==undefined)version=ret.mtime;return ret}
  return {kind:'file',name:path.split('/').pop(),getFile:()=>call('stat'),createSyncAccessHandle(){
   let closed=false,dirty=false
   const guard=()=>{if(closed)throw Error('InvalidStateError')}
   return {getSize(){guard();return call('stat').size},truncate(at){guard();call('truncate',{at});dirty=true},
    read(b,{at}){guard();let pos=0;while(pos<b.byteLength){const size=Math.min(32768,b.byteLength-pos),r=call('read',{at:at+pos,size}),s=atob(r.data);if(s.length!==r.size||s.length>size)throw Error('IOError');for(let j=0;j<s.length;j++)b[pos+j]=s.charCodeAt(j);pos+=s.length;if(s.length<size)break}return pos},
    write(b,{at}){guard();let pos=0;while(pos<b.byteLength){const size=Math.min(32768,b.byteLength-pos),data=btoa(String.fromCharCode(...b.subarray(pos,pos+size)));call('write',{at:at+pos,size,data});dirty=true;pos+=size}return pos},
    flush(){guard();if(dirty){call('flush');dirty=false}},close(){this.flush();closed=true}
   }
  }}
 }
 function dir(p,root){
  return {kind:'directory',name:p?p.split('/').pop():'microterm-workspace',
   async getDirectoryHandle(n,opt){const path=join(p,n);if(!p&&n==='.tinyarm-9p-meta')return self.mtRights();if(!p&&reserved(n))return root.getDirectoryHandle(n,opt);rpc('directory',path,{create:!!opt?.create});return dir(path)},
   async getFileHandle(n,opt){const path=join(p,n);if(!p&&reserved(n))throw Error('TypeMismatchError');return file(path,rpc('file',path,{create:!!opt?.create}))},
   async *entries(){if(!p){for await(const [n,h] of root.entries())if(reserved(n)&&n!=='.tinyarm-9p-meta')yield [n,h];yield ['.tinyarm-9p-meta',await self.mtRights()]}let start=0,stamp='';for(;;){const r=rpc('list',p,{start,stamp});for(const [n,f]of r.entries){if(/^\.mt-write-/i.test(n))continue;const path=join(p,n);yield[n,f.kind==='directory'?dir(path):file(path,f)]}if(!r.more)break;if(!r.entries.length)throw Error('IOError');start+=r.entries.length;stamp=r.stamp}},
   async removeEntry(n){const path=join(p,n);if(reserved(path))throw Error('NotAllowedError');const old=rpc('stat',path);rpc('remove',path,{id:old.id,expectedMtime:old.mtime})}
  }
 }
 self.mtWS={root:root=>dir('',root),reserved,rpc,dir}
}
function patch(src,slot){
 if(typeof slot!=='string'||!/^mtws-[a-f0-9]{32}-[0-9]{1,10}$/.test(slot))throw Error('Missing workspace slot')
 function edit(a,b){if(src.split(a).length!==2)throw Error('Workspace worker mismatch '+a.slice(0,45));src=src.replace(a,()=>b)}
 const root='return c||=er().then(t=>t.getDirectoryHandle(e,{create:!0}))';edit(root,root+'.then(self.mtWS.root)')
 edit('return l||=er().then(e=>e.getDirectoryHandle(`.workspace-meta`,{create:!0}))',`return l||=er().then(e=>e.getDirectoryHandle(${JSON.stringify(slot)}))`)
 edit('async function S(){',`self.mtRights=async function(){return (await C()).getDirectoryHandle('.tinyarm-9p-meta',{create:true})};async function S(){`)
 edit('for(let[e,n]of p)t[e]=n;', 'for(let[e,n]of p)Object.defineProperty(t,e,{value:n,enumerable:true});')
 edit('for(let[e,t]of m.entries())n[e]=t;', 'for(let[e,t]of m.entries())Object.defineProperty(n,e,{value:t,enumerable:true});')
 for(const next of ['lr','V'])edit('catch{return!1}}async function '+next,'catch(err){if(!/NotFoundError|TypeMismatchError/.test(String(err)))throw err;return!1}}async function '+next)
 edit('async function V(e){return e?',`async function V(e){if(e&&!self.mtWS.reserved(e)&&!m.has(e)){try{return self.mtWS.rpc('stat',e).kind==='directory'?'dir':'file'}catch(err){if(err.message==='NotFoundError')return 'none';throw err}}return e?`)
 edit('async function R(e,t){let n=await S();',`async function R(e,t){let n=await S();if(e&&!t&&!self.mtWS.reserved(e))return self.mtWS.dir(e);`)
 edit('async function de(){','async function de(){throw Error(`NotAllowedError`);')
 edit('async function ni(e,t){',`async function ni(e,t){
 const {reserved,rpc}=self.mtWS
 if(!e||!t||reserved(e)!==reserved(t)||e===e.split('/')[0]&&reserved(e)||t===t.split('/')[0]&&reserved(t))throw Error('NotAllowedError')
 if(!reserved(e)){
  if(e===t)return
  if(t.startsWith(e+'/'))throw Error('InvalidModificationError')
  for(const x of _.keys())if(x===e||x===t||x.startsWith(e+'/')||x.startsWith(t+'/'))throw Error('InvalidStateError')
  const src=await V(e),target=await V(t)
  if(src==='none')throw Error('NotFoundError')
  if(src==='symlink'){if(target!=='none')throw Error('InvalidModificationError')}
  else{
   if(target==='symlink'||target!=='none'&&target!==src)throw Error('InvalidModificationError')
   for(const x of m.keys())if(F(x)===t)throw Error('InvalidModificationError')
   const source=rpc('stat',e), dest=target==='none'?null:rpc('stat',t)
   rpc('rename',e,{id:source.id,expectedMtime:source.mtime,to:t,target:dest?.id??null,version:dest?.mtime})
  }
  A(t);j(t);rr(e,t);ir(e,t);ri(e,t);return
 }
 `)
 edit('m.set(o,n);let s=D',`!function(){const link=sr(n,o.slice(0,Math.max(0,o.lastIndexOf('/'))).split('/').filter(Boolean));if(!link.segments||self.mtWS.reserved(link.segments.join('/'))!==self.mtWS.reserved(o))throw Error('NotAllowedError')}();m.set(o,n);let s=D`)
 edit('return or(r,n.followFinal)',`const resolved=or(r,n.followFinal);if(!('status'in resolved)&&self.mtWS.reserved(resolved.path)!==self.mtWS.reserved(r))return {status:63,error:'NotAllowedError'};return resolved`)
 edit('!(t.refs>0))){try{t.access.flush(),t.access.close()}catch{}_.delete(e)','!(t.refs>0))){try{t.access.flush(),t.access.close()}finally{_.delete(e)}')
 edit('if(s<=0)break;i+=s','if(s<=0)throw Error(`IOError`);i+=s')
 edit('if(u)return;u=!0;let e=await C()','if(u)return;let e=await C()')
 edit('p.has(``)||(p.set(``,E(!0,null)),w())','u=!0;p.has(``)||(p.set(``,E(!0,null)),w())')
 edit('if(e+=a,a<=0)break','if(e+=a,a<=0)throw Error(`IOError`)')
 edit('p.set(e,t)}catch{}try','p.set(e,t)}catch(err){if(err.name!==`NotFoundError`)throw err}try')
 edit('m.set(e,t)}catch{}u=!0;p.has','m.set(e,t)}catch(err){if(err.name!==`NotFoundError`)throw err}u=!0;p.has')
 return '('+mount.toString()+')();\n'+src
}
// The bundled shim otherwise implements rename by unlink + link, never invoking remote.path_rename.
function patchWasi(src){
 const anchor='const wasiInstance = new WASI(args, env, fds, {debug: !!message.wasiDebug});'
 if(src.split(anchor).length!==2)throw Error('Workspace WASI mismatch')
 return src.replace(anchor,()=>anchor+`
    {
     const imp=wasiInstance.wasiImport,prev=imp.path_rename
     imp.path_rename=(a,p,len,b,q,n)=>{
      const mem=new Uint8Array(wasiInstance.inst.exports.memory.buffer)
      const remote=(fd,ptr,size)=>{
       const h=wasiInstance.fds[fd];if(!(h instanceof WorkspaceRemoteFd||h instanceof MicrotermRootPreopen))return null
       if(ptr<0||size<1||size>4096||ptr+size>mem.length)throw Error('Invalid path')
       const name=new TextDecoder('utf-8',{fatal:true}).decode(mem.slice(ptr,ptr+size))
       if(name.includes('\\0')||name.includes('\\\\')||name!==name.trim())throw Error('Invalid path')
       if(h instanceof WorkspaceRemoteFd)return [h,name]
       const hit=splitWorkspaceSubpath(name)
       return hit.isWorkspace&&h.workspaceRootFd?[h.workspaceRootFd,hit.sub]:null
      }
      let from,to
      try{from=remote(a,p,len);to=remote(b,q,n)}catch{return 28}
      if(!from&&!to)return prev(a,p,len,b,q,n)
      if(!from||!to)return 63
      return from[0].path_rename(from[1],to[0],to[1])
     }
    }
 `)
}
module.exports={patch,patchWasi}
