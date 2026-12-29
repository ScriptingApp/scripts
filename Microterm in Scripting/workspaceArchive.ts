import type {nativeIO} from './workspaceIO'
import {transferPage} from './workspaceTransfer'
export async function archiveWorkspace(w:WebViewController,origin:string,source:string,slot:string,io:Awaited<ReturnType<typeof nativeIO>>){
 // Only expose bounded read operations to the active maintenance page.
 await w.addScriptMessageHandler('mtArchiveRead',async(msg:any,info)=>{
  const f=info?.frame,s=f?.securityOrigin
  if(!f?.isMainFrame||s?.protocol!=='http'||s.host!=='127.0.0.1'||'http://127.0.0.1:'+s.port!==origin||f.url!==origin+'/maintenance'||typeof msg!=='string'||msg.length>5000)return ''
  try{
   const q=JSON.parse(msg);if(!['list','read','stat'].includes(q?.op)||typeof q.path!=='string')return ''
   const v=await io.call(q);return JSON.stringify(v)
  }catch{return ''}
 },{includeFrameInfo:true})
 return async()=>{
  const side=await transferPage(w,source).side(slot)
  await io.call({op:'stat',path:''})
  return side
 }
}
