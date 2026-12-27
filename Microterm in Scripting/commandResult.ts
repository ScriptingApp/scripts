import {sandboxCall,wsStat} from './sandbox'

export interface CommandReceipt {
  commandId: string
  commandOk: boolean
  state: 'completed'|'unknown'|'result_error'
  exitCode: number
  output: string
  truncated: boolean
  timedOut: boolean
  resultError?: 'exit_unavailable'|'output_unavailable'|'submit_unknown'|'bridge_unavailable'
}
export function checkId(id:string){
  if(!/^c[1-9][0-9]{0,11}_[0-9]{13}$/.test(id))throw Error('Invalid command ID')
}
export function parseExit(text:string):number|null {
  // Both boot and daemon writers emit one LF. Reject a prefix visible during a write.
  if(typeof text!=='string'||!/^(0|[1-9][0-9]{0,2})\n$/.test(text))return null
  const n=Number(text.slice(0,-1));return n<=255?n:null
}
export function unknown(id:string,timedOut=false,why?:CommandReceipt['resultError']):CommandReceipt {
  return {commandId:id,commandOk:false,state:why?'result_error':'unknown',exitCode:-1,output:'',truncated:false,timedOut,...(why?{resultError:why}:{})}
}
export function outputLimit(n?:number){return Number.isFinite(n)&&Number(n)>0?Math.min(1000000,Math.max(1,Math.floor(Number(n)))):12000}
export async function readExit(wv:WebViewController,path:string,deadline=0){
  const until=Math.min(deadline,Date.now()+12000)
  for(let i=0;i<32;i++){
    if(i>=4&&Date.now()>=until)break
    if(i)await new Promise<void>(resolve=>setTimeout(()=>resolve(),Math.min(480,i*70)))
    try{
      const rc=parseExit(await sandboxCall(wv,'readExit',{relPath:path}))
      if(rc!==null)return rc
    }catch{}
  }
  return null
}
export async function readReceipt(wv:WebViewController,box:string,id:string,limit?:number,found=false,deadline=0):Promise<CommandReceipt>{
  checkId(id)
  const base=box+'/out/'+id
  if(!found){
    try{if(await wsStat(wv,base+'.rc')!=='file')return unknown(id)}
    catch{return unknown(id,false,'bridge_unavailable')}
  }
  const code=await readExit(wv,base+'.rc',deadline)
  if(code===null)return unknown(id,false,'exit_unavailable')
  const max=outputLimit(limit)
  for(let i=0;i<3;i++){
    if(i)await new Promise<void>(resolve=>setTimeout(()=>resolve(),i*90))
    try{
      const result=JSON.parse(await sandboxCall(wv,'readOutput',{relPath:base+'.out',depthLimit:max}))
      if(typeof result?.output!=='string'||typeof result.truncated!=='boolean'||result.output.length>max)continue
      return {commandId:id,commandOk:code===0,state:'completed',exitCode:code,output:result.output,truncated:result.truncated,timedOut:false}
    }catch{}
  }
  return unknown(id,false,'output_unavailable')
}
