// Exclusive maintenance listener. No VM assets, user files, command routes or
// path parameters over HTTP. Settings and native destinations are host-only.
import fs from 'node:fs'
import net from 'node:net'
import {createHash} from 'node:crypto'
import archive from './archive.cjs'
import native from './archiveNative.cjs'
import transfer from './archivePage.cjs'
const {need,verify,reader,writer}=archive
const {port,key,mode,base,file,config,budget,stage}=JSON.parse(process.argv[2])
need(Number.isInteger(port)&&port>1024&&port<65536&&/^[0-9a-f]{48}$/.test(key)&&['restore','export','workspace'].includes(mode))
const host='127.0.0.1:'+port,origin='http://'+host
const sha=b=>createHash('sha256').update(b).digest('hex')
let seq=0,w,r,first,info,extracted,failed=false,complete=false
const checks=[]
function operation(op,b){
  need(mode!=='workspace'&&!failed&&!complete,'closed')
  if(mode==='export'){
    if(op==='start'&&!w){
      const inventory=JSON.parse(b.toString('utf8'))
      w=writer(file,config,budget);w.expectOPFS(inventory)
      native.exportNative(base,w);return ''
    }
    need(w,'not started')
    if(op==='entry'){
      const h=JSON.parse(b.toString('utf8'));need(Array.isArray(h)&&typeof h[0]==='string'&&!archive.native.includes(h[0].split('/')[0]),'OPFS entry')
      w.begin(h);return ''
    }
    if(op==='chunk'){w.data(b);return sha(b)}
    if(op==='finish'){
      const out=w.finish(),verified=verify(file);need(verified.id===out.id,'archive readback');complete=true;return JSON.stringify(verified)
    }
  }else{
    if(op==='inspect'&&!info){
      info=verify(file)
      need(Number.isSafeInteger(budget)&&info.bytes<=budget,'space')
      return JSON.stringify(info)
    }
    if(op==='start'&&info&&!r){
      need(!fs.existsSync(stage),'stage exists')
      r=reader(file,info);fs.mkdirSync(stage)
      first=native.restoreNative(stage,r,checks);return ''
    }
    if(op==='next'&&r&&!extracted){
      const v=first||r.next();first=null
      if(v.done){need(v.done.id===info.id,'source changed');extracted=v.done}
      if(v.entry)need(!archive.native.includes(v.entry[0].split('/')[0]),'order')
      return v.data||JSON.stringify(v)
    }
    // The page acknowledges only after reopening and verifying its entire tree.
    if(op==='finish'&&extracted){
      for(const check of checks)check()
      complete=true;return JSON.stringify(extracted)
    }
  }
  throw Error('backup: protocol')
}
const server=net.createServer(s=>{
  s.on('error',()=>{});let buf=Buffer.alloc(0),end=false
  function reply(body,type='text/plain',status='200 OK'){
    const binary=Buffer.isBuffer(body),data=binary?body:Buffer.from(body)
    const headers=['HTTP/1.1 '+status,'Content-Length: '+data.length,'Content-Type: '+(binary?'application/octet-stream':type+'; charset=utf-8'),'Cross-Origin-Opener-Policy: same-origin','Cross-Origin-Embedder-Policy: require-corp','Cross-Origin-Resource-Policy: same-origin','Cache-Control: no-store','X-Content-Type-Options: nosniff',"Content-Security-Policy: default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",'Connection: close']
    if(binary)headers.push('X-Mt-Sum: '+sha(data))
    s.write(Buffer.from(headers.join('\r\n')+'\r\n\r\n'));s.end(data)
  }
  s.on('data',b=>{
    if(end)return
    buf=Buffer.concat([buf,b]);const i=buf.indexOf('\r\n\r\n')
    if(buf.length>278528||i>16380||i<0&&buf.length>16380)return s.destroy()
    if(i<0)return
    const lines=buf.subarray(0,i).toString('latin1').split('\r\n'),[verb,url]=lines.shift().split(' '),h=Object.create(null)
    for(const line of lines){const k=line.indexOf(':');if(k<=0)return s.destroy();const n=line.slice(0,k).toLowerCase();if(n in h)return s.destroy();h[n]=line.slice(k+1).trim()}
    const len=Number(h['content-length']||0)
    if(!['127.0.0.1','::ffff:127.0.0.1','::1'].includes(s.remoteAddress)||h.host!==host||'transfer-encoding' in h||!Number.isSafeInteger(len)||len<0||len>262144||buf.length>i+4+len)return s.destroy()
    if(buf.length<i+4+len)return
    end=true
    if(verb==='GET'&&url==='/__ping')return reply(key.slice(0,12))
    if(verb==='GET'&&url==='/maintenance')return reply('<!doctype html><title>Offline backup</title><script src="/bridge.js"></script>','text/html')
    if(verb==='GET'&&url==='/bridge.js')return reply('window.backup='+transfer.toString(),'application/javascript')
    if(verb!=='POST'||h.origin!==origin||h['x-mt-key']!==key||h['x-mt-seq']!==String(seq+1))return s.destroy()
    seq++
    try{reply(operation(url.slice(1),buf.subarray(i+4)))}catch(e){
      failed=true;try{r?.close()}catch{}try{w?.close()}catch{}
      reply(/^backup: [a-zA-Z0-9 -]+$/.test(e.message)?e.message:'storage or archive error','text/plain','409 Conflict')
    }
  })
})
server.on('error',()=>process.exit(1));server.listen({host:'127.0.0.1',port})
