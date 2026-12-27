// RPC time includes dispatch, permission prompts and queueing. Only bound waits
// for shared readiness. Never race a submission against a timer.
export class BeforeSubmission extends Error {
  constructor(readonly stage:string){ super('Submission deadline: '+stage) }
}
export class ExecBudget {
  readonly start = Date.now()
  private last = this.start
  readonly phases:Record<string,number> = {}
  readonly until:number
  constructor(deadline?:number){
    if(deadline!==undefined && (!Number.isSafeInteger(deadline)||deadline<=0||deadline>this.start+300000))throw Error('Invalid deadlineAt')
    this.until=deadline??0
  }
  mark(stage:string){
    const now=Date.now()
    this.phases[stage]=Math.max(0,now-this.last)
    this.last=now
  }
  check(stage:string){
    if(this.until&&(Date.now()>=this.until||Date.now()<this.start))throw new BeforeSubmission(stage)
  }
  async ready(stage:string,task:Promise<void>){
    if(!this.until){await task;this.mark(stage);return}
    const ms=this.until-Date.now()
    let timer:ReturnType<typeof setTimeout>|undefined
    try{
      await Promise.race([task,new Promise<void>((_,reject)=>{
        timer=setTimeout(()=>reject(new BeforeSubmission(stage)),Math.max(0,ms))
      })])
    }finally{if(timer!==undefined)clearTimeout(timer)}
    this.check(stage);this.mark(stage)
  }
  expired(stage:string){
    if(!(stage in this.phases))this.mark(stage)
    return {state:'not_submitted',exitCode:-1,commandOk:false,submitted:false,timedOut:true,output:'',truncated:false,timeoutStage:stage,ms:Math.max(0,Date.now()-this.start),phasesMs:this.phases}
  }
}
