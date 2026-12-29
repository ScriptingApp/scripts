const fs=require('node:fs')
const {createHash}=require('node:crypto')
const {native,CHUNK,regular,write,read,need}=require('./archive.cjs')
const sha=b=>createHash('sha256').update(b).digest('hex')
function list(p){
  need(fs.lstatSync(p).isDirectory(),'disk directory')
  return fs.readdirSync(p).sort()
}
function block(p,n){
  need(n>0&&n<=CHUNK,'native block size')
  const fd=fs.openSync(p,'r')
  try{return read(fd,n)}finally{fs.closeSync(fd)}
}
function journal(dir){
  const slots=['volume.0','volume.1'].map(name=>{
    const p=dir+'/'+name,n=regular(p)
    need(n>0&&n<=131072,'journal length');return block(p,n)
  })
  // Exact slot bytes bind epoch, gen, seq, inventory and dirty state. The
  // shared validator also authenticates the internal checksum and ext4 size.
  need(slots[0].equals(slots[1]),'journal mismatch')
  return slots[0]
}
// Compare discovery, the actual stream and a fresh scan after OPFS upload.
// No openStore() here: opening a source for recovery can modify its journal.
function scan(base,w){
  const listing=list(base),paths=native.filter(p=>listing.includes(p))
  const manifest=createHash('sha256')
  for(const volume of paths){
    const dir=base+'/'+volume,names=list(dir),slot=journal(dir)
    manifest.update(volume);manifest.update(sha(slot))
    if(w)w.begin([volume,-1])
    for(const name of names){
      const rel=volume+'/'+name,p=base+'/'+rel,stat=fs.lstatSync(p)
      need(stat.isFile()&&(!stat.nlink||stat.nlink===1),'native file')
      const n=stat.size
      need(Number.isSafeInteger(n)&&n>0&&n<=CHUNK,'native block size')
      manifest.update(JSON.stringify([name,n,stat.mtimeMs,stat.ino]))
      if(!w)continue
      w.begin([rel,n]);const b=block(p,n)
      if(name==='volume.0'||name==='volume.1')need(slot.equals(b),'journal changed')
      w.data(b);need(regular(p)===n,'disk changed')
    }
    need(slot.equals(journal(dir)),'journal changed')
  }
  return {paths,id:manifest.digest('hex')}
}
function exportNative(base,w){
  const initial=scan(base)
  const check=now=>need(now.id===initial.id,'native source changed')
  const recheck=()=>check(scan(base))
  w.expectNative?.(initial.paths,recheck)
  check(scan(base,w))
  // Plain writer adapters may not have a deferred finish hook.
  if(!w.expectNative)recheck()
}
// Called after preflight and only with a newly allocated, empty directory.
// Native entries always precede OPFS. The first OPFS record (or EOF) is returned.
// The maintenance bridge requests a second full readback after OPFS staging.
function restoreNative(base,r,checks=null){
  need(!list(base).length,'stage not empty')
  const staged=new Map()
  if(checks)checks.push(()=>{
    const roots=list(base)
    need(roots.length===staged.size,'native stage roots')
    for(const root of roots){
      const files=staged.get(root),dir=base+'/'+root
      need(files,'unexpected native root')
      const names=list(dir);need(names.length===files.size,'native stage entries')
      for(const name of names){
        const p=dir+'/'+name,sum=files.get(name)
        need(sum&&sha(block(p,regular(p)))===sum,'native stage readback')
      }
    }
    staged.clear()
  })
  for(;;){
    const e=r.next();if(e.done)return e
    const [name,n]=e.entry,[root,leaf]=name.split('/')
    if(!native.includes(root))return e
    const p=base+'/'+name
    if(n===-1){fs.mkdirSync(p);if(checks)staged.set(root,new Map());continue}
    const fd=fs.openSync(p,'wx')
    try{
      const b=r.next().data;need(b&&b.length===n&&n<=CHUNK,'native block')
      write(fd,b);fs.fsyncSync(fd)
      need(regular(p)===n&&block(p,n).equals(b),'native readback')
      if(checks)staged.get(root).set(leaf,sha(b))
    }finally{fs.closeSync(fd)}
  }
}
module.exports={exportNative,restoreNative}
