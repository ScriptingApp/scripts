// Runs only in a blank, same-origin maintenance page, not in the VM.
// Serialized with toString(): keep all browser helpers inside transfer().
async function transfer(key,mode,source,target,side){
  if(side&&mode!=='export')throw Error('Native workspace is export only')
  if(!crossOriginIsolated||location.hostname!=='127.0.0.1'||location.pathname!=='/maintenance')throw Error('origin')
  const generation=s=>typeof s==='string'&&/^mt-data-[a-f0-9]{32}$/.test(s)
  if(source==null)source=''
  if(source!==''&&!generation(source))throw Error('source generation')
  if(mode!=='export'&&(mode!=='restore'||!generation(target)||target===source))throw Error('restore target')
  const top=await navigator.storage.getDirectory(),chunk=262144
  let seq=0
  async function request(action,body=''){
    const res=await fetch('/'+action,{method:'POST',headers:{'X-Mt-Key':key,'X-Mt-Seq':String(++seq)},body,cache:'no-store',redirect:'error',credentials:'omit'})
    if(!res.ok)throw Error('archive '+action+': '+(await res.text()).slice(0,90))
    return res
  }
  const send=async(action,body)=>await(await request(action,body)).text()
  const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('')
  const roots=['microterm-workspace','.workspace-meta','microterm-disks']
  const reserved=['.microterm-sbx','.microterm-sbx-alpine']
  const disks=['microterm-disks/debian-arm64-ios','microterm-disks/alpine-arm64-ios']
  const meta=['.workspace-meta','microterm-workspace/.workspace-meta']
  const slots=['meta.json','meta.alt.json']
  const exact=(handle,name)=>{if(handle.name!==name)throw Error('OPFS alias');return handle}
  const directory=async(d,name)=>exact(await d.getDirectoryHandle(name),name)
  // Present native files under the original logical paths. Never fall back to old OPFS data.
  async function readHost(q){const reply=await window.webkit.messageHandlers.mtArchiveRead.postMessage(JSON.stringify(q));if(!reply)throw Error('Workspace unavailable');return JSON.parse(reply)}
  const folder=(name,entries)=>({kind:'directory',name,entries})
  const small=(name,text)=>{if(typeof text!=='string')throw Error('Missing portable metadata');return {name,kind:'file',getFile:async()=>new File([text],name,{lastModified:1})}}
  function nativeDir(name,path){return folder(name,async function*(){
    let start=0,stamp=''
    for(;;){const page=await readHost({op:'list',path,start,stamp});stamp=page.stamp
      for(const [n,s] of page.entries){
        if(n.startsWith('.mt-write-'))throw Error('Unfinished workspace write')
        const rel=path?path+'/'+n:n
        if(s.kind==='directory')yield [n,nativeDir(n,rel)]
        else yield [n,{kind:'file',name:n,async getFile(){
          const q={path:rel,id:s.id,expectedMtime:s.mtime};const st=await readHost({...q,op:'stat'});if(st.size!==s.size)throw Error('Workspace changed')
          return {size:s.size,lastModified:s.id+':'+s.mtime,slice(i,end){return {async arrayBuffer(){const b=new Uint8Array(Math.min(end,s.size)-i);let pos=0
            while(pos<b.length){const size=Math.min(32768,b.length-pos),part=await readHost({...q,op:'read',at:i+pos,size}),bin=atob(part.data);if(bin.length!==size)throw Error('Short workspace read');for(let a=0;a<size;a++)b[pos+a]=bin.charCodeAt(a);pos+=size}return b.buffer}}}}
        }}]
      }
      if(!page.more)break;if(!page.entries.length)throw Error('Workspace page stalled');start+=page.entries.length
    }
    if(!path)yield ['.tinyarm-9p-meta',folder('.tinyarm-9p-meta',async function*(){yield ['workspace-mode-v1.txt',small('workspace-mode-v1.txt',side.modes)]})]
  })}
  function combined(d){return folder('',async function*(){
    for await(const [n,h] of d.entries())if(n!=='microterm-workspace'&&n!=='.workspace-meta')yield[n,h]
    yield ['microterm-workspace',nativeDir('microterm-workspace','')]
    yield ['.workspace-meta',folder('.workspace-meta',async function*(){yield ['metadata.json',small('metadata.json',side.metadata)];yield ['symlinks.json',small('symlinks.json',side.links)]})]
  })}
  async function walk(d,p,visit,exporting){
    for await(const [name,f] of d.entries()){
      if(!p&&!roots.includes(name)){
        // Only the legacy origin root also contains runtime files and other generations.
        if(exporting&&(!source||f.kind==='directory'&&(/^microterm-(native-)?snapshots(-ws[1-9][0-9]{0,15})?$/.test(name)||/^mtws-[a-f0-9]{32}-[0-9]{1,10}$/.test(name))))continue
        throw Error('unexpected generation entry')
      }
      if(exporting&&p==='microterm-workspace'&&reserved.includes(name))continue
      if(exporting&&disks.includes(p)&&name==='mt31.lock'&&f.kind==='file')continue
      const path=p?p+'/'+name:name
      if(!name||name==='.'||name==='..'||/[\\/]/.test(name)||path.length>4096||path.split('/').length>128)throw Error('OPFS path')
      exact(f,name)
      if(f.kind!=='file'&&f.kind!=='directory')throw Error('OPFS kind')
      await visit(path,p,name,f)
      if(f.kind==='directory')await walk(f,path,visit,exporting)
    }
  }
  async function slice(file,i){
    const b=await file.slice(i,i+chunk).arrayBuffer()
    if(b.byteLength!==Math.min(chunk,file.size-i))throw Error('short OPFS read')
    return b
  }
  if(mode==='export'){
    const records=new Map(),inventory={paths:[],count:0,bytes:0,journals:[]}
    const root=source?await directory(top,source):top
    // Discovery, actual upload and postflight must see the same tree, even
    // when OPFS has no disks. Never derive workspace inclusion from disk mode.
    async function scan(pass){
      const current=source?await directory(top,source):top
      if(root.isSameEntry&&!await root.isSameEntry(current))throw Error('source replaced')
      let count=0,bytes=0,chars=0
      await walk(side?combined(current):current,'',async(path,parent,name,f)=>{
        const dir=f.kind==='directory',journal=disks.includes(parent)&&slots.includes(name)
        const file=dir?null:await f.getFile(),n=dir?-1:file.size
        chars+=path.length;bytes+=dir?0:n
        if(++count>1200000||chars>67108864||!Number.isSafeInteger(bytes)||bytes>1024**4)throw Error('OPFS limit')
        if(roots.includes(path)||meta.includes(path)||parent==='microterm-disks'){
          if(!dir||parent==='microterm-disks'&&!disks.includes(path))throw Error('OPFS directory')
        }
        if(meta.includes(parent)&&(dir||!['metadata.json','symlinks.json'].includes(name)||n>33554432))throw Error('workspace metadata')
        if(journal&&(dir||n<=0||n>4096))throw Error('OPFS journal')
        // Journal bytes bind epoch, writeGen, seq and dirty across all passes.
        const slot=journal?await slice(file,0):null,sum=slot?await digest(slot):''
        if(!pass){
          if(records.has(path))throw Error('duplicate OPFS path')
          records.set(path,{n,time:file?.lastModified,sum,pass})
          if(roots.includes(path)||disks.includes(path)||meta.includes(path)||meta.includes(parent))inventory.paths.push(path)
        }else{
          const old=records.get(path)
          if(!old||old.pass!==pass-1||old.n!==n||old.time!==file?.lastModified||old.sum!==sum)throw Error('OPFS source changed')
          old.pass=pass
        }
        if(pass!==1)return
        await send('entry',JSON.stringify([path,n]))
        if(dir)return
        for(let i=0;i<n;i+=chunk){
          const b=slot||await slice(file,i)
          if(await send('chunk',b)!==await digest(b))throw Error('upload mismatch')
        }
        const check=await f.getFile()
        if(check.size!==n||check.lastModified!==file.lastModified)throw Error('source changed')
      },true)
      if(!pass){
        inventory.count=count;inventory.bytes=bytes
        for(const disk of disks)if(records.has(disk)){
          const [a,b]=slots.map(s=>records.get(disk+'/'+s)?.sum)
          if(!a||a!==b)throw Error('OPFS journal mismatch')
          inventory.journals.push([disk,a])
        }
      }else if(count!==inventory.count||bytes!==inventory.bytes)throw Error('OPFS inventory changed')
    }
    await scan(0);await send('start',JSON.stringify(inventory))
    await scan(1);await scan(2)
    return JSON.parse(await send('finish'))
  }

  // OPFS lacks create-exclusive. Under the maintenance lock, a non-creating
  // lookup rejects even aliases of existing names. TypeMismatch is NOT absent.
  async function fresh(d,name,dir){
    const open=dir?'getDirectoryHandle':'getFileHandle'
    let absent=false
    try{await d[open](name)}catch(e){if(e.name!=='NotFoundError')throw e;absent=true}
    if(!absent)throw Error('OPFS target exists')
    const h=exact(await d[open](name,{create:true}),name)
    if(dir){for await(const _ of h.keys())throw Error('target not empty')}
    else if((await h.getFile()).size!==0)throw Error('target not empty')
    return h
  }
  // Fold fixed-width transport hashes in bounded batches, keeping only one
  // fingerprint per file for a fresh walk after the archive footer is verified.
  async function fingerprint(n,part){
    let chain='',batch=''
    for(let i=0;i<n;i+=chunk){
      const sum=await part(i)
      if(!/^[a-f0-9]{64}$/.test(sum))throw Error('chunk checksum')
      batch+=sum
      if(batch.length===8192){chain=await digest(new TextEncoder().encode(chain+batch));batch=''}
    }
    if(!chain&&batch.length<=64)return batch
    return digest(new TextEncoder().encode(chain+batch))
  }
  const info=JSON.parse(await send('inspect')),est=await navigator.storage.estimate()
  let left=info.opfs
  if(!Number.isSafeInteger(left)||left<0||!Number.isFinite(est.quota-est.usage)||est.quota-est.usage<left+67108864)throw Error('OPFS quota')
  const root=await fresh(top,target,true),staged=new Map()
  await send('start')
  for(;;){
    const {entry,done}=JSON.parse(await send('next'))
    if(done){
      if(done.id!==info.id||left!==0)throw Error('archive changed')
      const current=await directory(top,target)
      if(root.isSameEntry&&!await root.isSameEntry(current))throw Error('stage replaced')
      await walk(current,'',async(path,parent,name,f)=>{
        const expected=staged.get(path)
        if(!expected||(expected.n===-1)!==(f.kind==='directory'))throw Error('unexpected OPFS entry')
        staged.delete(path)
        if(expected.n===-1)return
        const file=await f.getFile()
        if(file.size!==expected.n||await fingerprint(file.size,async i=>digest(await slice(file,i)))!==expected.sum)throw Error('OPFS readback')
        const check=await f.getFile()
        if(check.size!==file.size||check.lastModified!==file.lastModified)throw Error('stage changed')
      },false)
      if(staged.size)throw Error('missing OPFS entries')
      return JSON.parse(await send('finish'))
    }
    const [path,n]=entry,a=path.split('/'),name=a.pop();let d=root
    if(!roots.includes(a[0]||name)||[...a,name].some(k=>!k||k==='.'||k==='..'||/[\\/]/.test(k))||staged.has(path))throw Error('OPFS path')
    if(!Number.isSafeInteger(n)||n< -1||n>left)throw Error('OPFS budget')
    if(n>=0)left-=n
    for(const k of a)d=await directory(d,k)
    const fh=await fresh(d,name,n===-1)
    if(n===-1){staged.set(path,{n});continue}
    const w=await fh.createWritable()
    try{
      const sum=await fingerprint(n,async i=>{
        const r=await request('next'),b=await r.arrayBuffer()
        if(b.byteLength!==Math.min(chunk,n-i))throw Error('short download')
        const sum=r.headers.get('X-Mt-Sum')
        if(await digest(b)!==sum)throw Error('download mismatch')
        await w.write(b);return sum
      })
      await w.close();staged.set(path,{n,sum})
    }catch(e){try{await w.abort()}catch{}throw e}
  }
}
module.exports=transfer
