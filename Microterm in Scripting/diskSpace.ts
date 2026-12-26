import {Script} from 'scripting'
import {defineFunction,pointer} from 'FFI'
// Darwin arm64 struct statfs: uint32 bsize, int32 iosize, uint64 blocks, bfree, bavail.
export async function freeMiB():Promise<number>{
  try {
    if(!(await Script.requestAccess(['cRuntime'])).includes('cRuntime'))return -1
    const pt=pointer('uint64_t'), u=pointer('uint8_t')
    const fn=defineFunction('statfs',{returns:'int32_t',parameters:[u,pt]})
    const buf=pt.allocate(512),path=u.allocate(32)
    try{
      const text='/private/var/mobile'
      for(let i=0;i<=text.length;i++)path.write(i,text.charCodeAt(i)||0)
      if(fn(path,buf)!==0)return -1
      const block=Number(BigInt(buf.read(0))&4294967295n),available=Number(buf.read(3))*block
      if(block<512||block>65536||!Number.isSafeInteger(available)||available<0)return -1
      return Math.floor(available/1048576)
    }finally{path.dispose();buf.dispose()}
  }catch{return -1}
}
