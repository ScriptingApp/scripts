import {Script} from 'scripting'
import {cfType, defineFunction, cfString, cfArrayElement, owned, borrowed, pointer} from 'FFI'

// Guest egress policy: only unicast Internet IPv4. No abbreviated or nondecimal forms.
export function publicIPv4(ip: unknown): ip is string {
  if (typeof ip !== 'string' || ip.length > 15 || !/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(ip)) return false
  const parts=ip.split('.').map(Number), [a,b,c]=parts
  if (parts.some(n=>n>255) || parts.join('.')!==ip || !a || a===10 || a===127 || a>=224) return false
  if (a===100 && b>=64 && b<=127 || a===169 && b===254 || a===172 && b>=16 && b<=31) return false
  if (a===192 && (b===168 || b===0 && (c===0 || c===2) || b===88 && c===99)) return false
  if (a===198 && (b===18 || b===19 || b===51 && c===100) || a===203 && b===0 && c===113) return false
  return true
}

export function internetName(s:unknown): s is string {
  return typeof s==='string' && s.length<=253 && s.includes('.') && /\.[a-z][a-z0-9-]+$/.test(s)
    && !/(^|\.)(local|localhost|test|example|onion|invalid|internal|arpa|lan|home|corp)$/.test(s)
    && s.split('.').every(v=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(v))
}

// Darwin CFHost is synchronous when unscheduled. Bind on the main thread, run only
// the bounded set of pending resolutions on a worker. No direct pointer arithmetic.
export function fakeRange(s:unknown):boolean {
  return typeof s==='string' && /^198\.(18|19)\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/.test(s) && s.split('.').every(v=>Number(v)<256)
}

export async function makeResolver(allowCandidate=false){
  if (!(await Script.requestAccess(['cRuntime'])).includes('cRuntime')) throw Error('Local DNS requires C runtime permission')
  const framework='CFNetwork'
  const type=cfType(defineFunction('CFHostGetTypeID',{framework,returns:'size_t',parameters:[]})())
  const make=defineFunction('CFHostCreateWithName',{framework,returns:owned(type),parameters:['CFAllocatorRef','CFStringRef']})
  const u8=pointer('uint8_t'),u64=pointer('uint64_t')
  const start=defineFunction('CFHostStartInfoResolution',{framework,returns:'uint8_t',parameters:[borrowed(type),'int32_t',u64]})
  const read=defineFunction('CFHostGetAddressing',{framework,returns:borrowed('CFArrayRef'),parameters:[borrowed(type),u8]})
  const len=defineFunction('CFDataGetLength',{returns:'CFIndex',parameters:[borrowed('CFDataRef')]})
  const bytes=defineFunction('CFDataGetBytePtr',{returns:borrowed(u8,{count:8,owner:0}),parameters:[borrowed('CFDataRef')]})
  function resolve(name:string){
    const label=cfString(name+'.')
    try {
      const host=make(null,label)
      if(!host) throw Error('CFHost creation failed')
      try {
        const errorSlot=u64.allocate(2), flag=u8.allocate()
        try {
          if (!start(host,0,errorSlot)) throw Error('CFHost resolution failed')
          const list=read(host,flag)
          if(!list) return ''
          try {
            let candidate='',mixed=list.length>48
            for(let i=0;i<Math.min(48,list.length);i++){
              const data=cfArrayElement(list,i,'CFDataRef'); if(!data)continue
              try {
                if(len(data)!==16)continue
                const p=bytes(data); if(!p)continue
                try {
                  if(p.read(0)!==16 || p.read(1)!==2)continue
                  const ip=[p.read(4),p.read(5),p.read(6),p.read(7)].join('.')
                  if(publicIPv4(ip))return ip
                  if(!fakeRange(ip)||candidate&&candidate!==ip)mixed=true
                  else candidate=ip
                } finally {p.dispose()}
              } finally {data.dispose()}
            }
            if(allowCandidate&&!mixed)return candidate
          } finally {list.dispose()}
        } finally {flag.dispose();errorSlot.dispose()}
      } finally {host.dispose()}
    } finally {label.dispose()}
    return ''
  }
  const pending=new Map<string,Promise<string>>()
  return async (name:string)=>{
    if(!internetName(name))return ''
    let job=pending.get(name)
    if(!job){
      if(pending.size>=6)throw Error('Resolver busy')
      job=new Promise<string>((done,fail)=>{
        Thread.runInBackground(()=>resolve(name)).then(
          result=>Thread.runInMain(()=>{pending.delete(name);done(result)}),
          err=>Thread.runInMain(()=>{pending.delete(name);fail(err)})
        )
      })
      pending.set(name,job)
    }
    let timer:any
    try{return await Promise.race([job,new Promise<string>((_,reject)=>{timer=setTimeout(()=>reject(Error('DNS timeout')),4500)})])}
    finally{clearTimeout(timer)}
  }
}
