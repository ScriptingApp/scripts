// Microterm local static server for Scripting's Node runtime.
// Usage: Node.start("server.mjs", { args: [port, siteRoot] })
// Serves the patched Microterm static mirror with COOP/COEP headers (crossOriginIsolated)
// and Brotli Content-Encoding for the local pack mirror.
import net from 'node:net'
import fs from 'node:fs'

const PORT = Number(process.argv[2] || 18900)
const ROOT = String(process.argv[3] || '')
import {createHash} from 'node:crypto'
import {openStore} from './nativeStore.cjs'
import volumeWorker from './nativeWorker.cjs'
import workspaceWorker from './workspaceWorker.cjs'
const wsSlot=process.argv[11]||''
const wsRevision=Number(process.argv[12]||0)
if(!Number.isSafeInteger(wsRevision)||wsRevision<0)throw Error('Workspace revision')
const snapSuffix=wsRevision?'-ws'+wsRevision:''
if(wsSlot&&!/^mtws-[a-f0-9]{32}-[0-9]{1,10}$/.test(wsSlot))throw Error('Workspace identity')
import installPackLoader from './packLoader.cjs'
const cap=Number(process.argv[4])*1073741824,auth=process.argv[5],budget=Number(process.argv[6]),ram=Number(process.argv[7])
if(!/^[0-9a-f]{48}$/.test(auth)||!ROOT.endsWith('/site')||!Number.isSafeInteger(cap)||!Number.isSafeInteger(ram))throw Error('invalid server parameters')
const pack=process.argv[8]||'debian-arm64-ios',alpine=pack==='alpine-arm64-ios'
if(!alpine&&pack!=='debian-arm64-ios')throw Error('Unknown OS')
const generation=process.argv[10]||''
if(generation&&!/^mt-data-[a-f0-9]{32}$/.test(generation))throw Error('Generation')
const dataRoot=ROOT.slice(0,-5)+(generation?'/'+generation:'')
if(generation){
 const record=JSON.parse(fs.readFileSync(dataRoot+'/restored.json','utf8'))
 if(record.generation!==generation||!Array.isArray(record.disks))throw Error('Incomplete restore')
 for(const [n] of record.disks)if(['native-v1','native-alpine-v1'].includes(n)&&!fs.lstatSync(dataRoot+'/'+n).isDirectory())throw Error('Missing restored disk')
}
const volumePath=dataRoot+(alpine?'/native-alpine-v1':'/native-v1')
let alpineFiles
function encoded(path,size){
 if(!path.startsWith('/packs/alpine-arm64-ios/'))return path.startsWith(BR_PREFIX)&&!path.endsWith('/manifest.json')
 if(!path.endsWith('.br'))return false
 if(!alpineFiles){const m=JSON.parse(fs.readFileSync(ROOT+'/packs/alpine-arm64-ios/manifest.json','utf8'));alpineFiles=[m.kernel,...m.rootfs.chunks]}
 const entry=alpineFiles.find(e=>path==='/packs/alpine-arm64-ios/'+e.file)
 if(!entry||![entry.compressedBytes,entry.uncompressedBytes].includes(size))throw Error('Invalid pack size')
 return size===entry.compressedBytes
}
let current=null
const check=v=>{if(!v)throw Error('Malformed disk request')}
function reply(s,b){let n=b.length,h=Buffer.alloc(n<126?2:n<65536?4:10);h[0]=130;h[1]=h.length===2?n:h.length===4?126:127;if(h.length===4)h.writeUInt16BE(n,2);if(h.length===10)h.writeUInt32BE(n,6);s.write(Buffer.concat([h,b]))}
function upgrade(s,h){
 const key=h['sec-websocket-key'];if(current||!key||h.origin!=='http://127.0.0.1:'+PORT||h['sec-websocket-protocol']!==auth||h.upgrade?.toLowerCase()!=='websocket')return s.destroy()
 let volume;try{volume=openStore(volumePath,cap,budget)}catch(e){console.log(String(e));return s.destroy()}
 current=s;let buf=Buffer.alloc(0),parts=[],len=0
 s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Protocol: '+auth+'\r\nSec-WebSocket-Accept: '+createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')+'\r\n\r\n')
 s.on('close',()=>{if(current===s){try{volume.close()}finally{current=null}}})
 s.on('data',chunk=>{try{
 buf=Buffer.concat([buf,chunk]);check(buf.length<=262144)
 while(buf.length>=6){let t=buf[0]&15,n=buf[1]&127,k=2;if(t===8){s.end(Buffer.from([136,0]));return}
 check((buf[1]&128)&&!(buf[0]&112)&&(t===(len?0:2)||t===9||t===10));if(n===126){k=4;n=buf.readUInt16BE(2)}else if(n===127){if(buf.length<10)return;k=10;check(!buf.readUInt32BE(2));n=buf.readUInt32BE(6)}
 check(n+len<=65552);if(buf.length<k+4+n)return
 const fin=buf[0]&128,a=buf.subarray(k+4,k+4+n);for(let j=0;j<n;j++)a[j]^=buf[k+j%4];if(t===9||t===10){check(n<=125&&fin);if(t===9){s.write(Buffer.concat([Buffer.from([138,n]),a]))}buf=buf.subarray(k+4+n);continue}parts.push(a);len+=n;buf=buf.subarray(k+4+n);if(!fin)continue
 const b=Buffer.concat(parts);parts=[];len=0;reply(s,volume.request(b))
 }
 }catch(e){console.log('disk stopped',String(e));s.destroy()}})
}
const wsWorker='/assets/workspace-fs-worker-CjeLn4MV.js'
// Scope only user data. The pack cache and exclusive writer lock remain global.
function scope(text,path){
 if(!generation)return text
 const child='.then(d=>d.getDirectoryHandle('+JSON.stringify(generation)+'))'
 function change(a,b){if(text.split(a).length!==2)throw Error('Storage runtime mismatch: '+path);text=text.replace(a,()=>b)}
 if(path===wsWorker)change('s=navigator.storage.getDirectory()','s=navigator.storage.getDirectory()'+child)
 else if(path.startsWith('/assets/main-')){
   const start='navigator.storage.getDirectory(),n;try{n=await t.getDirectoryHandle(`microterm-disks`)'
   change(start,start.replace('getDirectory()','getDirectory()'+child))
 }else{
   const disk=path==='/tinyarm/opfs-disk-worker.js'
   const anchor='self.navigator.storage.getDirectory();'
   const targets=disk?['disksRoot','snapsRoot']:['snapsRoot']
   for(const key of targets){const a=anchor+'\n'+(key==='disksRoot'?'  ':'    ')+'const '+key+' =';change(a,a.replace('getDirectory()','getDirectory()'+child))}
 }
 return text
}
function runtime(path,root=ROOT,capacity=cap,memory=ram,os=pack){
 if(wsSlot&&path===wsWorker)return workspaceWorker.patch(scope(fs.readFileSync(root+path,'utf8'),path),wsSlot)
 const cap=capacity,ram=memory,pack=os,alpine=os==='alpine-arm64-ios'
 if(cap&&path==='/tinyarm/opfs-disk-worker.js'){
   const anchor="m.packId!=='debian-arm64-ios'"
   if(volumeWorker.split(anchor).length!==2)throw Error('Native disk worker mismatch')
   return volumeWorker.replace(anchor,"m.packId!=='"+pack+"'")
 }
 const main=/^\/assets\/main-[a-zA-Z0-9_-]+\.js$/.test(path)
 if(path==='/tinyarm/opfs-disk-worker.js'){
   let text=scope(fs.readFileSync(root+path,'utf8'),path)
   const anchor="getDirectoryHandle('microterm-snapshots')",close='await writeMeta(diskSizeBytes).catch(() => {});',finish="postMessage({type: 'closed'});"
   for(const a of [anchor,close,finish])if(text.split(a).length!==2)throw Error('Disk close runtime mismatch')
   text=text.replace(close,'if(mtFatal)throw Error("Disk stopped");await writeMeta(diskSizeBytes);').replace(finish,"if(mtFatal)throw Error('Disk stopped');postMessage({type:'closed'});")
   return text.replace(anchor,"getDirectoryHandle('microterm-snapshots"+snapSuffix+"')")
 }
 if(generation&&(path===wsWorker||path==='/tinyarm/opfs-disk-worker.js'))return scope(fs.readFileSync(root+path,'utf8'),path)
 if(!main&&path!=='/tinyarm/microterm-worker.js')return null
 let text=fs.readFileSync(root+path,'utf8')
 function edit(a,b){if(text.indexOf(a)<0||text.indexOf(a)!==text.lastIndexOf(a))throw Error('Incompatible runtime: '+a.slice(0,32));text=text.replace(a,()=>b)}
 if(main){
   // A synchronous pagehide terminates the disk worker before its queued flush.
   // Stop the producer, then wait for the worker's own serialized close receipt.
   edit('window.__mtDiskState=()=>',`window.__mtFinishDisk=()=>{
     if(this.mtClosing)return this.mtClosing;
     const disk=this.diskWorker;
     if(!disk||disk!==a||this.disposed||window.__mtDiskError)return Promise.resolve('unavailable');
     this.mtClosing=new Promise(resolve=>{
       this.clearTimers();this.worker?.terminate();this.worker=null;
       const finish=v=>{clearTimeout(timer);disk.removeEventListener('message',reply);resolve(v)};
       const reply=e=>{const k=e.data?.type;if(k==='closed')finish('closed');else if(k==='mt-stop'||k==='error')finish('failed')};
       const timer=setTimeout(()=>finish('timeout'),8000);
       disk.addEventListener('message',reply);disk.postMessage({type:'close'});
     });return this.mtClosing
   };window.__mtDiskState=()=>`)
   // Show measured transfer progress or elapsed time, never animate towards 96%.
   edit('let t=/resum|restoring vm snapshot/i.test(o),n=window.setInterval(()=>{m(e=>{let n=t?97:96;return e>=n?e:Math.min(n,e+(t?1:e<82?3:e<91?2:1))})},t?250:600)', 'let n=window.setInterval(()=>{let z=document.querySelector(`.terminal-loading-pct`);if(z&&window.__mtPhase===`running`)z.textContent=Math.max(0,Math.floor((Date.now()-window.__mtPhaseSince)/1000))+`s`},1000)')
   edit('let t=f7(a,o,i,f.current);', 'let t=f7(a,o,i,f.current);let phase=i?.status===`progress`&&i.totalBytes>0&&i.loadedBytes<i.totalBytes?`pack`:a;if(window.__mtPhase!==phase)window.__mtPhaseSince=Date.now();window.__mtPhase=phase;window.__mtPackBytes=Number(i?.loadedBytes)||0;if(phase===`pack`&&i.detail?.startsWith(`Retry `))t.label=i.detail;')
   edit('children:`${String(b).padStart(3,` `)}%`','children:i?.status===`progress`&&i.totalBytes>0&&i.loadedBytes<i.totalBytes?Math.floor(100*i.loadedBytes/i.totalBytes)+`%`:a===`running`?Math.max(0,Math.floor((Date.now()-(window.__mtPhaseSince||Date.now()))/1000))+`s`:`…`')
   // Snapshot restore reopens 9p files by name. Never capture a command whose
   // output/script is about to be unlinked by the ScriptSession host.
   edit('requestLiveSnapshot(){if(!this.diskCtrl', 'requestLiveSnapshot(){if(window.__mtCmdCount>0||performance.now()<(window.__mtCmdUntil||0))return;window.__mtSnapBusy=()=>this.snapshotInFlight;if(!this.diskCtrl')
   // Keep the selected VM in sync with the native session until the next boot.
   edit('`Host reports `,c,` logical cores.`','`Host reports `,c,` logical cores. Core changes apply on restart and invalidate the current RAM snapshot.`')
   edit('`Dynamically compile hot AArch64 blocks to WebAssembly modules.`','`Compile hot AArch64 blocks to WebAssembly. Changes apply on restart.`')
   edit('`Disconnects wsproxy immediately. Re-enabling requires VM reboot.`','`Disconnect this session immediately. Restart to use the script network policy again.`')
   edit('checked:i.networkDisabled,onChange:', 'disabled:i.networkDisabled,checked:i.networkDisabled,onChange:')
   edit('ni(F.netDisabled,e.networkDisabled?`1`:`0`),e.networkDisabled&&','e.networkDisabled&&')
   edit('`Override wsproxy Endpoint`','`Device networking (managed by Scripting)`')
   edit('`Route guest ethernet frames to a custom wsproxy WebSocket URL.`','`Uses the local TCP bridge. External wsproxy overrides are unavailable.`')
   edit('checked:i.wsOverrideEnabled,onChange:', 'disabled:true,checked:false,onChange:')
   edit('disabled:!i.wsOverrideEnabled,value:i.wsOverrideUrl','disabled:true,value:``')
   edit('placeholder:wr(),spellCheck:!1','placeholder:`Local only`,spellCheck:!1')
   edit('wsUrlOverride:f.wsOverrideEnabled?f.wsOverrideUrl:void 0','wsUrlOverride:void 0')
   edit('`Cloudflare AI Voice Endpoint`','`Voice transcription endpoint`')
   edit('`Powered by Workers AI (`,I.jsx(`code`,{children:`@cf/openai/whisper-large-v3-turbo`}),`) via AI Gateway. Leave blank for default.`','`Optional. Audio is sent to your selected HTTPS endpoint. Leave blank to disable.`')
   edit('placeholder:fa(),spellCheck:!1','placeholder:`https://…/v1/transcriptions`,spellCheck:!1')
   edit('try{_e.current??=new ha,await _e.current.start()', 'try{if(!/^https:\\/\\//i.test(f.voiceEndpointOverride.trim()))throw Error(`Configure a trusted HTTPS transcription endpoint first.`);_e.current??=new ha,await _e.current.start()')
   edit('}},[Tt]),sn=_.useCallback(async()=>{let e=_e.current;', '}},[Tt,f.voiceEndpointOverride]),sn=_.useCallback(async()=>{let e=_e.current;')
   edit('`Ask your browser to protect /workspace and root disk from automatic eviction`','`Request WebKit storage protection for the workspace, snapshots and OPFS disks only.`')
   edit('`Protect Storage`','`Protect WebKit Storage`')
   if(cap){
    edit('disabled:b,onClick:()=>j(e=>!e)','disabled:true,onClick:()=>{}')
    edit('`Reset Root Disk`','`Native disk · reset unavailable`')
    edit('if(ne)return;re(!0),v(`none`),S(!0),ee(null),te(null),O(`Erasing persistent root disk...`)','return;')
   }
   edit('function br(e){let t=',`function br(e){return '${alpine?'alpine':'debian'}'}function unusedRoute(e){let t=`)
   edit('()=>xr(s)',`()=>${JSON.stringify(pack)}`)
   edit('window.location.assign(Sr(e))', 'window.__mtSelectOS(e)')
   edit('`Navigates to `,I.jsx(`code`,{children:`/debian`}),` or `,I.jsx(`code`,{children:`/alpine`}),` and restarts the VM. Files in`,` `,I.jsx(`code`,{children:`/workspace`}),` are preserved.`','`Select the OS for the next launch. Separate disks and snapshots; shared /workspace.`')
   if(alpine&&text.includes('`https://cdn.microterm.dev/packs`'))edit('`https://cdn.microterm.dev/packs`','`/packs`')
   if(cap){
    edit('window.__mtDisk={requested:e',`e=${cap};window.__mtDisk={backend:'native',requested:e`)
    edit('mtManaged:true,isIOS:l','mtKey:window.__mtNativeKey,mtManaged:true,isIOS:l')
    edit('...window.__mtDisk,verified:', '...window.__mtDisk,storedBytes:(Atomics.load(this.diskCtrl,13)>>>0)*4294967296+(Atomics.load(this.diskCtrl,12)>>>0),verified:')
   }
   if(ram)edit("mtRamMiB:new URLSearchParams(location.search).get('mt_ram')==='2560'?2560:0",'mtRamMiB:'+ram)
 }else{
   installPackLoader(edit)
   if(cap||snapSuffix)edit("getDirectoryHandle('microterm-snapshots',", "getDirectoryHandle('microterm-"+(cap?'native-':'')+"snapshots"+snapSuffix+"',")
   if(ram){
     edit('const mtLargeRam = !!message.isIOS && message.mtRamMiB === 2560;', 'const mtLargeRam = !!message.isIOS && message.mtRamMiB >= 512;')
     edit('if (mtLargeRam && grantedWasmMiB >= 3072) return 2560;',`if(grantedWasmMiB >= ${ram} + ${ram<=384?128:512})return ${ram};`)
   }
 }
 const scopedText=scope(text,path)
 return wsSlot&&path==='/tinyarm/microterm-worker.js'?workspaceWorker.patchWasi(scopedText):scopedText
}
// The server holds the origin before the first rename. Do not expose an
// incomplete site or accept volume connections until the owner releases it.
let serving=false,checked=false
const prepared=new Map()
function preflight(root,full){
 const html=fs.readFileSync(root+'/index.html','utf8')
 const entries=[...html.matchAll(/<script\b[^>]*\bsrc=["'](\/assets\/main-[\w-]+\.js)["']/gi)]
 if(entries.length!==1)throw Error('entry')
 const main=entries[0][1]
 // Syntax smoke test only. No downloaded code runs under Node. Substitute
 // module-only import.meta for this check, never for the actual response.
 function compile(source){new Function('"use strict";\n'+source.replace(/\bimport\.meta\b/g,'({})'))}
 const profiles=full?[['debian-arm64-ios',0,0],['alpine-arm64-ios',0,384],
     ['debian-arm64-ios',8589934592,2560],['alpine-arm64-ios',8589934592,3072]]:[[pack,cap,ram]]
 prepared.clear()
 for(const [os,size,mem] of profiles){
   for(const path of [main,'/tinyarm/microterm-worker.js','/tinyarm/opfs-disk-worker.js',...(generation||wsSlot?[wsWorker]:[])]){
     const text=runtime(path,root,size,mem,os)??fs.readFileSync(root+path,'utf8')
     compile(text)
     if(!full)prepared.set(path,text)
   }
 }
 compile(fs.readFileSync(root+'/tinyarm/microterm-cpu-worker.js','utf8'))
}
const BR_PREFIX = '/packs/'

const MIME = {
  html: 'text/html; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  mjs: 'application/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  wasm: 'application/wasm',
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff2: 'font/woff2',
  png: 'image/png',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  gz: 'application/gzip',
  txt: 'text/plain; charset=utf-8',
}

function baseHeaders() {
  return [
    'Cross-Origin-Opener-Policy: same-origin',
    'Cross-Origin-Embedder-Policy: require-corp',
    'Cross-Origin-Resource-Policy: same-origin',
    'Access-Control-Allow-Origin: *',
    'Cache-Control: no-store',
  ]
}

function sendText(socket, method, status, text) {
  const body = Buffer.from(text, 'utf8')
  const head = [
    'HTTP/1.1 ' + status,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Length: ' + body.length,
    ...baseHeaders(),
    'Connection: close',
    '',
    '',
  ].join('\r\n')
  if (method === 'HEAD') socket.end(Buffer.from(head, 'latin1'))
  else socket.end(Buffer.concat([Buffer.from(head, 'latin1'), body]))
}

function sendFile(socket, method, filePath, relPath, reqHeaders) {
  let fd = null
  try {
    fd = fs.openSync(filePath, 'r')
    const total = fs.fstatSync(fd).size
    const ext = filePath.split('.').pop().toLowerCase()
    const mime = MIME[ext] || 'application/octet-stream'
    let status = '200 OK'
    let start = 0
    let end = total - 1
    const extra = ['Accept-Ranges: bytes']

    const range = reqHeaders['range']
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
      if (m) {
        if (!m[1] && m[2]) {
          start = Math.max(0, total - parseInt(m[2], 10))
          end = total - 1
        } else {
          start = m[1] ? parseInt(m[1], 10) : 0
          end = m[2] ? parseInt(m[2], 10) : total - 1
        }
        if (start < 0 || start > end || end >= total) {
          fs.closeSync(fd)
          sendText(socket, method, '416 Range Not Satisfiable', 'bad range')
          return
        }
        status = '206 Partial Content'
        extra.push('Content-Range: bytes ' + start + '-' + end + '/' + total)
      }
    }
    const length = end - start + 1
    const isBr = encoded(relPath,total)
    if (isBr) extra.push('Content-Encoding: br')

    const head = [
      'HTTP/1.1 ' + status,
      'Content-Type: ' + mime,
      'Content-Length: ' + length,
      ...extra,
      ...baseHeaders(),
      'Connection: close',
      '',
      '',
    ].join('\r\n')

    if (method === 'HEAD') {
      fs.closeSync(fd)
      socket.end(Buffer.from(head, 'latin1'))
      return
    }

    const headBuf = Buffer.from(head, 'latin1')
    let pos = start
    let remaining = length
    const CHUNK = 64 * 1024
    let started = false
    function pump() {
      try {
        if (!started) {
          started = true
          socket.write(headBuf)
        }
        while (remaining > 0) {
          const want = Math.min(CHUNK, remaining)
          const buf = Buffer.allocUnsafe(want)
          const n = fs.readSync(fd, buf, 0, want, pos)
          if (n <= 0) break
          pos += n
          remaining -= n
          if (!socket.write(n === want ? buf : buf.subarray(0, n))) {
            socket.once('drain', pump)
            return
          }
        }
        try { fs.closeSync(fd) } catch (_) {}
        fd = null
        socket.end()
      } catch (e) {
        console.log('PUMP ERR', String(e))
        try { if (fd !== null) fs.closeSync(fd) } catch (_) {}
        fd = null
        try { socket.destroy() } catch (_) {}
      }
    }
    pump()
  } catch (e) {
    console.log('SEND ERR', String(e))
    if (fd !== null) {
      try { fs.closeSync(fd) } catch (_) {}
    }
    sendText(socket, method, '500 Internal Server Error', String(e))
  }
}

function handle(socket, method, target, reqHeaders) {
  try {
    if (method !== 'GET' && method !== 'HEAD') {
      sendText(socket, method, '405 Method Not Allowed', 'method not allowed')
      return
    }
    let p = decodeURIComponent(target.split('?')[0].split('#')[0])
    if (p === '' || p === '/') p = '/index.html'
    if (p.indexOf('..') >= 0) {
      sendText(socket, method, '400 Bad Request', 'bad path')
      return
    }
    const file = ROOT + p
    let st = null
    try { st = fs.statSync(file) } catch (_) {}
    if (st && st.isFile()) {
      sendFile(socket, method, file, p, reqHeaders)
      return
    }
    if (p.startsWith('/packs/') || p.startsWith('/assets/') || p.startsWith('/tinyarm/')) {
      sendText(socket, method, '404 Not Found', 'not found: ' + p)
      return
    }
    sendFile(socket, method, ROOT + '/index.html', '/index.html', reqHeaders)
  } catch (e) {
    sendText(socket, method, '500 Internal Server Error', String(e))
  }
}

const server = net.createServer((socket) => {
  let buf = Buffer.alloc(0)
  let done = false
  socket.on('data', (chunk) => {
    if (done) return
    buf = Buffer.concat([buf, chunk])
    if (buf.length > 65536) {
      done = true
      try { socket.destroy() } catch (_) {}
      return
    }
    const idx = buf.indexOf('\r\n\r\n')
    if (idx < 0) return
    done = true
    const head = buf.subarray(0, idx).toString('latin1')
    const lines = head.split('\r\n')
    const rl = lines[0].split(' ')
    const method = rl[0] || 'GET'
    const target = rl[1] || '/'
    const headers = {}
    for (let i = 1; i < lines.length; i++) {
      const k = lines[i].indexOf(':')
      if (k > 0) headers[lines[i].slice(0, k).trim().toLowerCase()] = lines[i].slice(k + 1).trim()
    }
    if(headers.host!=='127.0.0.1:'+PORT||!['127.0.0.1','::ffff:127.0.0.1','::1'].includes(socket.remoteAddress))return socket.destroy()
    const pathOnly = target.split('?')[0]
    if (pathOnly === '/__ping') {
      sendText(socket, method, '200 OK', auth.slice(0,12))
      return
    }
    if (pathOnly === '/__stop') {
      if(headers['x-mt-key']!==auth)return socket.destroy()
      sendText(socket, method, '200 OK', 'stopping')
      try { server.close() } catch (_) {}
      setTimeout(() => process.exit(0), 50)
      return
    }
    if(!serving && (pathOnly==='/__check'||pathOnly==='/__enable')){
      if(method!=='POST'||headers['x-mt-key']!==auth)return socket.destroy()
      const suffix=headers['x-mt-stage']||''
      if(suffix&&!/^\.bootstrap-\d+-[a-z0-9]+$/.test(suffix))return socket.destroy()
      if(pathOnly==='/__enable'){
        if(!checked)return sendText(socket,method,'409 Conflict','unchecked')
        serving=true
      }else try{
        checked=false
        preflight(ROOT+suffix,!!suffix||headers['x-mt-full']==='1')
        checked=!suffix
      }catch(e){
        console.log('Preflight failed',e.name,String(e.message).slice(0,65))
        return sendText(socket,method,'409 Conflict','runtime')
      }
      return sendText(socket,method,'200 OK','ok')
    }
    if(!serving)return sendText(socket,method,'503 Service Unavailable','starting')
    if(cap&&pathOnly==='/__volume')return upgrade(socket,headers)
    try {
      const js=prepared.get(pathOnly)??runtime(pathOnly)
      prepared.delete(pathOnly)
      if(js!==null){
        const body=Buffer.from(js,'utf8')
        const hdr=['HTTP/1.1 200 OK','Content-Type: application/javascript; charset=utf-8','Content-Length: '+body.length,...baseHeaders(),'Connection: close','',''].join('\r\n')
        socket.write(Buffer.from(hdr));socket.end(method==='HEAD'?Buffer.alloc(0):body);return
      }
    }catch(e){console.log(String(e));sendText(socket,method,'500 Internal Server Error','Runtime mismatch');return}
    handle(socket, method, target, headers)
  })
  socket.on('error', () => {})
})

server.on('error', (e) => {
  console.log('SERVER ERROR', e && e.message, e && e.code)
  process.exit(1)
})

// A custom OPFS origin still shares the same mirror with the default one.
const ownerPort=Number(process.argv[9]||PORT)
if(ownerPort===PORT)server.listen(PORT)
else {
  const reserve=net.createServer(s=>s.destroy())
  reserve.on('error',()=>process.exit(1))
  reserve.listen(ownerPort,()=>server.listen(PORT))
}
