// MTBACK01: sequential binary archive. Each entry is a length-prefixed JSON
// descriptor followed by exactly size bytes, then a SHA-256 digest. The footer
// covers settings, ordering, descriptors and digests. Integrity, NOT encryption
// or source authentication. Only restore trusted user-selected archives.
const fs=require('node:fs')
const {createHash}=require('node:crypto')
const MAGIC='MTBACK01', CHUNK=262144, G=1073741824
const packs=['debian-arm64-ios','alpine-arm64-ios']
const native=['native-v1','native-alpine-v1']
const opfsDisks=packs.map(p=>'microterm-disks/'+p)
const opfsRoots=['microterm-disks','microterm-workspace','.workspace-meta']
const roots=[...native,...opfsRoots]
const sidecars=['metadata.json','symlinks.json']
const anchors=[...opfsRoots,...opfsDisks,'microterm-workspace/.workspace-meta',
  ...['.workspace-meta','microterm-workspace/.workspace-meta'].flatMap(p=>sidecars.map(f=>p+'/'+f))]
const hash=()=>createHash('sha256')
const sha=b=>hash().update(b).digest('hex')
const need=(ok,what='format')=>{if(!ok)throw Error('backup: '+what)}
const int=(x,min,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max
const cap=x=>int(x,8,128)
const extent=/^e(0|[1-9][0-9]{0,5})$/
function settings(s){
  need(Array.isArray(s)&&s.length===5&&packs.includes(s[0])&&(s[1]===0||cap(s[1]))&&
    [0,320,384,512,1024,1536,2048,2560,3072].includes(s[2])&&
    (s[3]===0||s[1]===0&&cap(s[3]))&&int(s[4],1),'settings')
}
function normal(path){
  need(typeof path==='string'&&path.length<=4096&&Buffer.from(path).toString('utf8')===path,'path')
  const a=path.split('/')
  need(a.length<=128&&roots.includes(a[0])&&a.every(k=>k&&k!=='.'&&k!=='..'&&!/[\\\u0000-\u001f\u007f]/.test(k)&&Buffer.byteLength(k)<=255),'path')
  return a
}
// Selection is a preference, not proof of initialization. Check both possible
// stores of this pack against discovery, then every inactive store as well.
function matchDisks(config,paths,discovered,actual){
  const selected=paths[packs.indexOf(config[0])]
  for(const p of paths){
    // Absent in both: not initialized. Absent only in stream: data loss.
    need(discovered.includes(p)===actual.has(p),p===selected?'selected disk inventory':'inactive disk inventory')
  }
}
function tree(){
  const dirs=new Set(),seen=new Set(),vols=new Map()
  let bytes=0,opfs=0,names=0,opfsCount=0
  function entry(h){
    need(Array.isArray(h)&&h.length===2,'descriptor')
    const [path,size]=h,a=normal(path),[root,sub]=a,dir=size===-1,name=a[a.length-1]
    if(native.includes(root))need(!opfsCount,'native after OPFS')
    else opfsCount++
    names+=path.length
    need(seen.size<1200000&&names<=64*1024*1024&&!seen.has(path),'duplicate or limit')
    need(int(size,-1,512*G),'size')
    if(a.length===1)need(dir,'root')
    else need(dirs.has(a.slice(0,-1).join('/')),'parent')
    if(root==='.workspace-meta'||root==='microterm-workspace'&&sub==='.workspace-meta'){
      const depth=root==='.workspace-meta'?1:2
      need(a.length===depth?dir:a.length===depth+1&&!dir&&sidecars.includes(name)&&size<=32*1024*1024,'workspace metadata')
    }else if(root==='microterm-workspace'){
      // Never replay the inbox of an old guest, even on the first cold boot.
      need(!['.microterm-sbx','.microterm-sbx-alpine'].includes(sub?.toLowerCase()),'reserved workspace')
    }else{
      const host=native.includes(root),depth=host?1:2
      if(!host&&sub)need(packs.includes(sub),'pack')
      if(a.length<=depth){
        need(dir,'volume directory')
        if(a.length===depth)vols.set(path,{host,pack:sub,slots:[],sizes:new Map()})
      }else{
        need(a.length===depth+1&&!dir,'volume file')
        const v=vols.get(a.slice(0,-1).join('/'))
        const slot=(host?['volume.0','volume.1']:['meta.json','meta.alt.json']).indexOf(name)
        if(slot>=0)need(size>0&&size<=(host?131072:4096),'journal length')
        else{
          need(extent.test(name)&&int(size,1,host?CHUNK:8388608),'extent')
          v.sizes.set(Number(name.slice(1)),size)
        }
        if(slot>=0||name==='e0')return track(b=>{if(slot>=0)v.slots[slot]=b;else v.superblock=b},slot>=0?size:2048)
      }
    }
    return track()
    function track(store,limit){
      seen.add(path);if(dir)dirs.add(path)
      else{bytes+=size;if(!native.includes(root))opfs+=size;need(bytes<=1024*G,'total bytes')}
      return store?b=>store(Buffer.from(b.subarray(0,limit))):null
    }
  }
  function finish(config,source){
    need(vols.size>0,'no disk volumes')
    if(source?.native)matchDisks(config,native,source.native,vols)
    if(source?.opfs){
      const {paths,count,bytes:total,journals}=source.opfs
      matchDisks(config,opfsDisks,paths,vols)
      for(const [path,sum] of journals){
        const slots=vols.get(path).slots
        need(slots[0]&&slots[1]&&sha(slots[0])===sum&&sha(slots[1])===sum,'OPFS generation changed')
      }
      need(opfs===total&&opfsCount===count&&anchors.every(p=>paths.includes(p)===seen.has(p)),'OPFS source inventory')
    }
    const disks=[]
    for(const [path,v] of vols)disks.push([path,volume(v)])
    return {count:seen.size,bytes,opfs,disks}
  }
  function clear(){dirs.clear();seen.clear();vols.clear()}
  return {entry,finish,clear}
}
function volume({host,pack,slots,sizes,superblock:b}){
  need(slots[0]&&slots[1]&&slots[0].equals(slots[1]),'journal mismatch')
  const obj=JSON.parse(slots[0].toString('utf8'))
  const stride=host?CHUNK:8388608
  let size,m
  if(host){
    need(Array.isArray(obj)&&obj.length===2&&sha(JSON.stringify(obj[1]))===obj[0],'native checksum')
    m=obj[1];size=m.cap
    need(m.v===1&&cap(size/G)&&int(m.gen,0)&&typeof m.map==='string','native metadata')
    const map=Buffer.alloc(size/stride/8)
    const index=Array.from(sizes).sort((a,b)=>a[0]-b[0]).map(([i,n])=>{map[i>>3]|=1<<(i&7);return i+':'+n})
    need(map.toString('base64')===m.map&&sha(index.join(','))===m.inventory,'native inventory')
  }else{
    const {checksum,...body}=obj;m=body;size=m.sizeBytes
    need(sha(JSON.stringify(body))===checksum&&m.version===3&&m.pack===pack&&m.extentBytes===stride&&int(m.writeGen,0)&&m.seeded===true&&int(size,stride,128*G)&&size%stride===0,'OPFS metadata')
  }
  need(m.dirty===false&&int(m.seq,1)&&typeof m.epoch==='string'&&/^[0-9a-f]{32}$/.test(m.epoch),'unclean disk')
  for(const i of sizes.keys())need(i*stride<size,'extent beyond disk')
  need(b&&b.length===2048&&b.readUInt16LE(1080)===0xef53,'ext4')
  const log=b.readUInt32LE(1048),hi=b.readUInt32LE(1120)&128?b.readUInt32LE(1360):0
  const n=(hi*4294967296+b.readUInt32LE(1028))*1024*2**log
  need(log<=6&&n<=size&&n>=(host?8*G:stride)&&(!host||log===2),'filesystem size')
  return size
}
function frame(h){
  const b=Buffer.from(JSON.stringify(h)),head=Buffer.alloc(4)
  need(int(b.length,1,32768),'frame length');head.writeUInt32LE(b.length,0)
  return Buffer.concat([head,b])
}
function regular(p){const s=fs.lstatSync(p);need(s.isFile()&&(!s.nlink||s.nlink===1)&&int(s.size,0),'regular file');return s.size}
function read(fd,n){const b=Buffer.alloc(n);need(fs.readSync(fd,b,0,n,null)===n,'short read');return b}
function write(fd,b){need(fs.writeSync(fd,b,0,b.length,null)===b.length,'short write')}
// Scripting Node emulates an open file with an in-memory mirror. Keep the
// same sequential MTBACK01 stream, split it into independently closed parts.
const PART=2*1024*1024
const piece=(path,i)=>path+'/part-'+String(i).padStart(6,'0')
function output(path){
  need(!fs.existsSync(path),'destination exists');fs.mkdirSync(path)
  let parts=[],n=0,index=0
  function flush(){
    if(!n)return
    const b=Buffer.concat(parts,n),p=piece(path,index++)
    const fd=fs.openSync(p,'wx')
    try{write(fd,b);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
    need(regular(p)===n,'part write');parts=[];n=0
  }
  function add(b){for(let i=0;i<b.length;){const k=Math.min(PART-n,b.length-i);parts.push(b.subarray(i,i+k));i+=k;n+=k;if(n===PART)flush()}}
  return {add,flush}
}
function input(path){
  need(fs.lstatSync(path).isDirectory(),'backup folder')
  const count=fs.readdirSync(path).length
  need(int(count,1,600000),'part count')
  const last=regular(piece(path,count-1));need(int(last,1,PART),'last part')
  const size=(count-1)*PART+last
  let part=null,at=0,i=0
  function take(n){
    const out=Buffer.alloc(n)
    for(let j=0;j<n;){
      if(!part||at===part.length){
        const p=piece(path,i),len=++i===count?last:PART
        need(i<=count&&regular(p)===len,'missing part');part=fs.readFileSync(p);at=0;need(part.length===len,'part size')
      }
      const k=Math.min(part.length-at,n-j);out.set(part.subarray(at,at+k),j);j+=k;at+=k
    }
    return out
  }
  return {size,take}
}
function writer(path,config,budget){
  settings(config);need(int(budget,1),'space')
  config=config.slice()
  const t=tree(),manifest=hash(),source={}
  let stream=output(path),left=0,digest=null,capture=null
  function expectOPFS({paths,count,bytes,journals}){
    need(!source.opfs&&Array.isArray(paths)&&paths.length<=anchors.length&&new Set(paths).size===paths.length&&
      paths.every(p=>anchors.includes(p))&&int(count,paths.length,1200000)&&int(bytes,0,1024*G),'OPFS inventory')
    const disks=opfsDisks.filter(p=>paths.includes(p))
    need(Array.isArray(journals)&&journals.length===disks.length&&journals.every((j,i)=>
      Array.isArray(j)&&j.length===2&&j[0]===disks[i]&&typeof j[1]==='string'&&/^[0-9a-f]{64}$/.test(j[1])),'OPFS journals')
    source.opfs={paths:paths.slice(),count,bytes,journals:new Map(journals)}
  }
  function expectNative(paths,recheck){
    need(!source.native,'duplicate native inventory')
    source.native=paths.slice();source.recheck=recheck
    if(source.opfs)need(paths.length||opfsDisks.some(p=>source.opfs.paths.includes(p)),'no disk volumes')
  }
  function close(){stream=null;t.clear()}
  function put(b,sign=false){budget-=b.length;need(budget>=0,'space');stream.add(b);if(sign)manifest.update(b)}
  try{put(Buffer.from(MAGIC),true);put(frame(config),true)}catch(e){close();throw e}
  function seal(){if(!left&&digest){put(digest.digest(),true);digest=null}}
  function begin(h){
    need(!left,'unfinished file');capture=t.entry(h);put(frame(h),true)
    if(h[1]!==-1){left=h[1];digest=hash();seal()}
  }
  function data(b){
    need(left>0&&b.length===Math.min(left,CHUNK),'chunk length')
    if(capture){capture(b);capture=null}
    put(b);digest.update(b);left-=b.length;seal()
  }
  function finish(){
    try{
      need(!left,'unfinished file')
      source.recheck?.()
      const info=t.finish(config,source),id=manifest.digest('hex')
      put(frame(['end',id,info.count,info.bytes]));stream.flush();return {...info,id}
    }finally{close()}
  }
  return {begin,data,finish,close,expectOPFS,expectNative}
}
// Pull API: a consumer must reach the footer, then re-read staged data and
// compare before switching the active generation. Never extract over live data.
// Pass the original verify() result during extraction. Reserve each complete
// payload before even returning the name (including the first OPFS entry).
function reader(path,expected=null){
  let stream=input(path)
  const size=stream.size,manifest=hash(),t=tree()
  let hostLeft,opfsLeft,entriesLeft
  if(expected){
    need(size===expected.size&&int(expected.bytes,0)&&int(expected.opfs,0,expected.bytes)&&int(expected.count,1,1200000),'preflight')
    hostLeft=expected.bytes-expected.opfs;opfsLeft=expected.opfs;entriesLeft=expected.count
  }
  let offset=0,left=0,digest=null,capture,config
  function close(){stream=null;t.clear()}
  function get(n){need(n<=size-offset,'truncated');offset+=n;return stream.take(n)}
  function header(){
    const len=get(4),n=len.readUInt32LE(0);need(int(n,1,32768),'frame length')
    const raw=get(n),obj=JSON.parse(raw.toString('utf8')),f=frame(obj)
    need(raw.equals(f.subarray(4)),'noncanonical frame');return [obj,f]
  }
  try{
    const m=get(8);need(m.toString('utf8')===MAGIC,'version');manifest.update(m)
    const [c,f]=header();settings(c);config=c;manifest.update(f)
    if(expected)need(JSON.stringify(config)===JSON.stringify(expected.config),'settings changed')
  }catch(e){close();throw e}
  function check(){if(!left&&digest){const b=get(32);need(b.equals(digest.digest()),'file checksum');manifest.update(b);digest=null}}
  function next(){
    if(left){
      const b=get(Math.min(CHUNK,left));if(capture){capture(b);capture=null}
      digest.update(b);left-=b.length;check();return {data:b}
    }
    const [h,raw]=header()
    if(Array.isArray(h)&&h[0]==='end'){
      const info=t.finish(config),id=manifest.digest('hex')
      if(expected)need(!hostLeft&&!opfsLeft&&!entriesLeft&&id===expected.id,'archive changed')
      need(h.length===4&&h[1]===id&&h[2]===info.count&&h[3]===info.bytes&&offset===size&&input(path).size===size,'footer')
      close();return {done:{...info,config,id,size}}
    }
    capture=t.entry(h)
    if(expected){
      need(entriesLeft-- > 0,'entry budget')
      const n=Math.max(0,h[1])
      if(native.includes(h[0].split('/')[0])){hostLeft-=n;need(hostLeft>=0,'native budget')}
      else{opfsLeft-=n;need(opfsLeft>=0,'OPFS budget')}
    }
    manifest.update(raw)
    if(h[1]!==-1){left=h[1];digest=hash();check()}
    return {entry:h}
  }
  return {next,close,config}
}
function verify(path){const r=reader(path);try{for(;;){const {done}=r.next();if(done)return done}}finally{r.close()}}
module.exports={writer,reader,verify,native,CHUNK,regular,write,read,need}
