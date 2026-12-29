import {nativeIO} from './workspaceIO'
export async function mountWorkspace(w:WebViewController,origin:string,io:Awaited<ReturnType<typeof nativeIO>>,alive:()=>boolean){
 await w.addScriptMessageHandler('mtWorkspaceIO',async (msg:any,info)=>{
  const f=info?.frame,s=f?.securityOrigin
  if(!f?.isMainFrame||s?.protocol!=='http'||s.host!=='127.0.0.1'||'http://127.0.0.1:'+s.port!==origin||f.url?.split(/[?#]/)[0]!==origin+'/'||!alive()||typeof msg!=='string'||msg.length>52000)return '{"error":"NotAllowedError"}'
  try{
    const q=JSON.parse(msg)
    if([q.path,q.to].some(p=>typeof p==='string'&&/(^|\/)\.mt-write-/i.test(p)))throw Error('NotAllowedError')
    if(['write','remove','rename','truncate','flush'].includes(q.op)&&typeof q.expectedMtime!=='string')throw Error('InvalidStateError')
    return JSON.stringify(await io.call(q))
  }catch(e:any){const err=String(e.message);return JSON.stringify({error:/^[A-Za-z]{1,30}Error$/.test(err)?err:'IOError'})}
 },{includeFrameInfo:true})
 await w.addUserScript({source:`(()=>{
 if(location.origin!==${JSON.stringify(origin)}||location.pathname!=='/')return;
 const Native=window.Worker,send=window.webkit.messageHandlers.mtWorkspaceIO;
 window.Worker=class extends Native{constructor(url,opts){super(url,opts);
 if(new URL(url,location.href).href!==location.origin+'/assets/workspace-fs-worker-CjeLn4MV.js')return;
 this.addEventListener('message',async e=>{
  if(e.data?.type!=='mt:ws')return;e.stopImmediatePropagation();const {sab,request}=e.data;
  if(!(sab instanceof SharedArrayBuffer)||sab.byteLength!==65540)return;
  const flag=new Int32Array(sab,0,1);let count=-1;
  try{const text=await send.postMessage(JSON.stringify(request));const buf=new TextEncoder().encode(text);if(buf.length<=65536){new Uint8Array(sab,4).set(buf);count=buf.length}}
  finally{Atomics.store(flag,0,count);Atomics.notify(flag,0)}
 })}}
 })()`,injectionTime:'documentStart',forMainFrameOnly:true})
}
