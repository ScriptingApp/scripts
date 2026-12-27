// Host side. Entry is only reached after binding the fixed server port, an
// authenticated loopback upgrade and acquisition of the WebKit writer lock.
const fs=require('node:fs')
const {createHash,randomBytes}=require('node:crypto')
const G = 1073741824, S = 262144, MAX = 128 * G
function requireOK(v, why) { if (!v) throw Error('native: '+why) }
const digest = x => createHash('sha256').update(x).digest('hex')
const nonce = () => randomBytes(16).toString('hex')
function regular(path) {
  const st=fs.lstatSync(path)
  requireOK(st.isFile() && (!st.nlink || st.nlink===1),'not a regular disk file')
  return st.size
}
function boundary(x) {return Number.isSafeInteger(x) && x>=8*G && x<=MAX && x%G===0}
function openStore(dir, requested, budget) {
  requireOK(boundary(requested) && Number.isSafeInteger(budget) && budget>0,'capacity')
  const fresh=!fs.existsSync(dir)
  if(fresh)fs.mkdirSync(dir)
  requireOK(fs.lstatSync(dir).isDirectory(),'disk directory')
  const paths=[dir+'/volume.0',dir+'/volume.1']
  const sizes=new Map(), handles=new Map(), dirty=new Set()
  let bytes=0, changed=false, failed=false, timer=null, closed=false
  const file=i=>dir+'/e'+i
  function slot(i) {
    const path=paths[i]
    if(!fs.existsSync(path))return null
    if(regular(path)>131072)return null
    const raw=fs.readFileSync(path,'utf8')
    try {
      const [hash,v]=JSON.parse(raw)
      if(!v||v.v!==1||hash!==digest(JSON.stringify(v))||!boundary(v.cap)||
        !Number.isSafeInteger(v.seq)||v.seq<1||!Number.isSafeInteger(v.gen)||v.gen<0||
        typeof v.dirty!=='boolean'||!/^[0-9a-f]{32}$/.test(v.epoch)||typeof v.map!=='string')return null
      return v
    } catch {return null}
  }
  const copies=paths.map((_,i)=>slot(i))
  let active=(copies[1]?.seq||0)>(copies[0]?.seq||0)?1:0
  let meta=copies[active]
  requireOK(fresh || meta,'missing or corrupt disk journal; refusing initialization')
  const previous=meta?.cap||0, cap=Math.max(previous,requested)
  const map=Buffer.alloc(Math.ceil(cap/S/8))
  const mark=i=>{map[i>>3]|=1<<(i&7)}
  for(const name of fs.readdirSync(dir)) {
    if(/^volume\.[01]$/.test(name))continue
    requireOK(/^e(0|[1-9][0-9]{0,5})$/.test(name),'unknown disk content')
    const i=Number(name.slice(1)),n=regular(file(i))
    requireOK(i*S<previous && n>0 && n<=S,'bad extent')
    mark(i);sizes.set(i,n);bytes+=n
  }
  const inventory=()=>digest([...sizes].sort((a,b)=>a[0]-b[0]).map(([i,n])=>i+':'+n).join(','))
  const recover=!fresh && (meta.dirty || copies.some(x=>!x || x.seq!==meta.seq))
  if(!fresh) {
    const baseline=Buffer.from(meta.map,'base64')
    requireOK(baseline.length===previous/S/8 && baseline.every((v,k)=>(map[k]&v)===v),'missing extent')
    if(!meta.dirty)requireOK(meta.inventory===inventory(),'extent size changed')
    requireOK(sizes.get(0)>=2048,'incomplete initialization')
  }
  let gen=meta?.gen||0
  const epoch=fresh||recover||cap!==previous?nonce():meta.epoch
  let headroom=budget
  function save(isDirty) {
    const v={v:1,seq:(meta?.seq||0)+1,epoch,cap,gen,dirty:isDirty,map:map.toString('base64'),inventory:isDirty?'':inventory()}
    const data=Buffer.from(JSON.stringify([digest(JSON.stringify(v)),v]))
    for(const i of [1-active,active]) {
      const fd=fs.openSync(paths[i],'w+')
      try {
        requireOK(fs.writeSync(fd,data,0,data.length,0)===data.length,'short journal write')
        fs.fsyncSync(fd)
      } finally {fs.closeSync(fd)}
      requireOK(fs.readFileSync(paths[i]).equals(data),'journal readback')
      active=i
    }
    meta=v
  }
  function release(i) {
    const fd=handles.get(i)
    if(dirty.has(i)){fs.fsyncSync(fd);dirty.delete(i)}
    fs.closeSync(fd);handles.delete(i)
  }
  function flush() {
    requireOK(!failed&&!closed,'volume offline')
    if(timer!==null){clearTimeout(timer);timer=null}
    for(const i of dirty)fs.fsyncSync(handles.get(i))
    dirty.clear()
    if(changed){save(false);changed=false}
  }
  function close() {
    if(closed)return
    if(timer!==null)clearTimeout(timer)
    try {if(!failed)flush()} finally {
      closed=true
      for(const fd of handles.values())try{fs.closeSync(fd)}catch{}
      handles.clear()
    }
  }
  function access(off,data,write) {
    requireOK(!failed&&!closed,'offline')
    const i=Math.floor(off/S),at=off%S,n=data.length
    requireOK(Number.isSafeInteger(off)&&off>=0&&n>0&&n<=65536&&at+n<=S&&off+n<=cap,'bounds')
    const old=sizes.get(i)||0
    if(!write&&at>=old)return
    const add=Math.max(0,at+n-old)
    if(write) {
      requireOK(add<=headroom,'storage reserve')
      if(!meta.dirty)save(true)
      changed=true
    }
    if(!handles.has(i)) {
      if(handles.size>=24)release(handles.keys().next().value)
      if(old)requireOK(regular(file(i))===old,'extent changed')
      handles.set(i,fs.openSync(file(i),old?'r+':'wx+'))
    }
    const fd=handles.get(i)
    if(write) {
      requireOK(fs.writeSync(fd,data,0,n,at)===n,'short write')
      gen++;dirty.add(i);headroom-=add;bytes+=add
      sizes.set(i,old+add);mark(i)
      if(timer===null)timer=setTimeout(()=>{timer=null;try{flush()}catch{failed=true}},1500)
    } else {
      const want=Math.min(n,old-at)
      requireOK(fs.readSync(fd,data,0,want,at)===want,'short read')
    }
  }
  if(!fresh){
    const b=Buffer.alloc(1024);access(1024,b,false)
    const fsSize=b.readUInt32LE(4)*4096
    requireOK(b.readUInt16LE(56)===0xef53&&b.readUInt32LE(24)===2&&fsSize>=8*G&&fsSize<=previous,'bad superblock')
  }
  if(fresh||recover||cap!==previous)save(fresh)
  function request(b) {
    try {
      requireOK(!closed&&!failed&&b.length>=16,'offline or bad frame')
      const op=b[0],off=b.readUInt32LE(4)+b.readUInt32LE(8)*4294967296,n=b.readUInt32LE(12)
      requireOK(n<=65536&&b.length===16+(op===2?n:0),'frame size')
      if(op===5)return Buffer.from(JSON.stringify({cap,previous,gen,epoch,recover,fresh,bytes}))
      if(op===6)return Buffer.from(map)
      if(op===1){const a=Buffer.alloc(n);access(off,a,false);return a}
      if(op===2)access(off,b.subarray(16),true)
      else if(op===3||op===4)flush()
      else throw Error('unknown disk request')
      const ack=Buffer.alloc(16)
      ack.writeUInt32LE(gen>>>0,0);ack.writeUInt32LE(Math.floor(gen/4294967296),4)
      ack.writeUInt32LE(bytes>>>0,8);ack.writeUInt32LE(Math.floor(bytes/4294967296),12)
      return ack
    }catch(e){failed=true;throw e}
  }
  return {request,close}
}

module.exports={openStore}
