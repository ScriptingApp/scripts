import {defineFunction,pointer} from 'FFI'

// No VPN management API: examine the kernel's selected IPv4 source for this
// specific destination. UDP connect selects a route without sending a datagram.
export function bindPath(){
  const bytes=pointer('uint8_t'),ints=pointer('int'),sizes=pointer('size_t'),u32=pointer('uint32_t')
  const sysctl=defineFunction('sysctl',{returns:'int',parameters:[ints,'uint32_t',bytes,sizes,pointer('uint8_t'),'size_t']})
  const socket=defineFunction('socket',{returns:'int',parameters:['int','int','int']})
  const connect=defineFunction('connect',{returns:'int',parameters:['int',bytes,'uint32_t']})
  const local=defineFunction('getsockname',{returns:'int',parameters:['int',bytes,u32]})
  const close=defineFunction('close',{returns:'int',parameters:['int']})
  const index=defineFunction('if_nametoindex',{returns:'uint32_t',parameters:[bytes]})
  function source(ip:string,port:number){
    const fd=socket(2,2,0);if(fd<0)return ''
    try {
      const a=bytes.allocate(16),size=u32.allocate()
      try {
        ;[16,2,port>>>8,port&255,...ip.split('.').map(Number)].forEach((v,k)=>a.write(k,v));size.write(0,16)
        if(connect(fd,a,16)||local(fd,a,size)||size.read()!==16||a.read(1)!==2)return ''
        return [4,5,6,7].map(k=>a.read(k)).join('.')
      }finally{a.dispose();size.dispose()}
    }finally{close(fd)}
  }
  // Darwin NET_RT_IFLIST: ifa_msghdr + DWORD aligned sockaddrs, RTA_IFA=32.
  function path(ip:string,port:number){
    const addr=source(ip,port);if(!addr || addr===ip)return null
    const b=bytes.allocate(65536),l=sizes.allocate(),m=ints.allocate(6)
    try {
      ;[4,17,0,2,3,0].forEach((v,k)=>m.write(k,v));l.write(0,65536)
      if(sysctl(m,6,b,l,null,0)!==0||l.read()>65536)return null
      const size=l.read(),a=(i:number)=>b.read(i),u16=(i:number)=>a(i)+256*a(i+1)
      const rows:string[]=[];let match=0
      for(let o=0;o<size;){
        const end=o+u16(o);if(o+4>size||end<o+4||end>size||a(o+2)!==5)return null
        if(a(o+3)===12){
          if(end<o+20)return null
          const id=u16(o+12);let p=o+20
          for(let bit=1;bit<=32;bit*=2)if(a(o+4)&bit){
            if(p>=end||p+a(p)>end)return null
            if(bit===32&&a(p)===16&&a(p+1)===2){
              const v=[4,5,6,7].map(k=>a(p+k)).join('.')
              rows.push(id+':'+v)
              if(v===addr){if(match||!id)return null;match=id}
            }
            p+=Math.max(4,(a(p)+3)&~3)
          }
        }
        o=end
      }
      if(match){
        const label=bytes.allocate(16)
        try{for(let n=0;n<32;n++){
          const text='utun'+n
          for(let j=0;j<text.length;j++)label.write(j,text.charCodeAt(j))
          if(index(label)===match)return {addr,stamp:match+'|'+rows.join('|')}
        }}finally{label.dispose()}
      }
      return null
    }finally{b.dispose();l.dispose();m.dispose()}
  }
  return (ip:string,port=443)=>{try{return path(ip,port)}catch{return null}}
}
