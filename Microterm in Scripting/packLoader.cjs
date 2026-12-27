// Installed into the locked Worker by the same path as runtime preflight.
// No changes to saved site hashes, snapshot identities or OPFS cache names.
function installPackLoader(edit) {
  const prefix = 'async function fetchStreamToOpfs('
  edit(prefix, mtLoader.toString()+'\n'+prefix)
  edit('const tTrunc0 = performance.now();', `
          const resume = syncHandle.getSize() === rootfsTotalBytes;
          const loader = mtLoader(syncHandle, chunks, chunkOffsets, rootfsTotalBytes, emitProgress);
          // A stale ready marker must never validate an interrupted rewrite.
          try { await cacheDir.removeEntry(markerName); } catch(e) { if(e.name!=='NotFoundError') throw e; }
          const tTrunc0 = performance.now();`)
  edit('while (nextIdx < chunks.length) {\n              const i = nextIdx;', 'while (!loader.stopped && nextIdx < chunks.length) {\n              const i = nextIdx;')
  edit('const stats = await fetchStreamToOpfs(', 'const stats = await loader.chunk(i, resume, ')
  edit('await Promise.all(Array.from({length: Math.min(concurrency, chunks.length)}, runWorker));', `await loader.run(runWorker, Math.min(2, chunks.length));`)
  edit('markerSync.write(encoded, {at: 0});',`if(markerSync.write(encoded, {at: 0})!==encoded.length)throw Error('Incomplete pack marker');`)
  edit("postDebug('warn', 'opfs-pack-cache-fallback', {",`throw opfsErr;
      postDebug('warn', 'opfs-pack-cache-fallback', {`)
  edit('// 3. Fallback: keep chunks in memory without single contiguous allocation', `if(!cacheDir)throw Error('OPFS unavailable: persistent storage required');
  // 3. Fallback: keep chunks in memory without single contiguous allocation`)
}

function mtLoader(handle, chunks, offsets, total, emit) {
    let end = 0, max = 0
    for (const [i,c] of chunks.entries()) {
      const n = c.uncompressedBytes
      if (!Number.isSafeInteger(n) || n<=0 || n>128*1048576 || offsets[i]!==end || !/^[a-f0-9]{64}$/.test(c.sha256)) throw Error('Invalid rootfs part '+i)
      end += n
      max = Math.max(max,n)
    }
    if(!chunks.length || !Number.isSafeInteger(end) || end!==total)throw Error('Invalid rootfs length')
    // Only one verification buffer even when two streams are active. WebCrypto
    // snapshots the input; wait for completion before the next OPFS read.
    let buffer, tail=Promise.resolve(), failure
    const controllers = new Set()
    const check = i => {
      const work = tail.then(async()=>{
        if(failure)throw failure
        if(!buffer)buffer=new Uint8Array(max)
        const bytes=buffer.subarray(0,chunks[i].uncompressedBytes)
        if(handle.read(bytes,{at:offsets[i]})!==bytes.length)throw Error('Short OPFS read')
        const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
        return Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')===chunks[i].sha256
      })
      tail=work.then(()=>{},()=>{})
      return work
    }
    return {
      get stopped(){return !!failure},
      async run(worker,count){
        await Promise.all(Array.from({length:count},async()=>{
          try{await worker()}catch(e){
            if(!failure)failure=e||Error('Pack download interrupted')
            for(const c of controllers)c.abort()
          }
        }))
        buffer=null
        if(failure)throw failure
      },
      async chunk(i,resume,url,sync,offset,size,wire,progress,cache){
        if(resume && await check(i)){
          progress(wire)
          return {written:size,headersMs:0,streamMs:0,opfsWriteMs:0,totalMs:0,writeCalls:0}
        }
        for(let n=0;n<3;n++){
          if(failure)throw failure
          if(n){
            progress(0)
            emit('progress',true,'Retry '+n+'/2 · part '+(i+1))
            await new Promise(resolve=>setTimeout(resolve,600*n*n))
            if(failure)throw failure
          }
          const ctl=new AbortController()
          controllers.add(ctl)
          let timer,received=0,writes=0,reason='network',retry=true
          const start=performance.now()
          const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>{reason='idle timeout';ctl.abort()},45000)}
          try{
            arm()
            const res=await fetch(url,{credentials:'omit',mode:'cors',cache:n?'no-store':cache,signal:ctl.signal})
            const headersMs=Math.round(performance.now()-start)
            if(res.status!==200){
              reason='HTTP '+res.status
              retry=[408,429,500,502,503,504].includes(res.status)
              throw Error(reason)
            }
            if(!res.body)throw Error('Missing stream')
            const reader=res.body.getReader()
            for(;;){
              const {done,value}=await reader.read()
              if(ctl.signal.aborted || failure)throw Error('Stopped')
              if(done)break
              if(!value?.byteLength)continue
              arm()
              if(received+value.byteLength>size){reason='oversize';retry=false;throw Error(reason)}
              retry=false
              if(sync.write(value,{at:offset+received})!==value.byteLength)throw Error('Short OPFS write')
              received+=value.byteLength;writes++
              progress(Math.min(wire, Math.round(received/size*wire)))
              retry=true
            }
            clearTimeout(timer)
            if(received!==size){reason='incomplete';throw Error(reason)}
            retry=false
            sync.flush()
            if(!await check(i)){retry=true;reason='SHA-256 mismatch';throw Error(reason)}
            const totalMs=Math.round(performance.now()-start)
            return {written:size,headersMs,streamMs:totalMs-headersMs,totalMs,writeCalls:writes}
          }catch(e){
            ctl.abort()
            if(failure)throw failure
            if(!retry && reason==='network')throw e
            if(!retry||n===2)throw Error('Rootfs part '+(i+1)+'/'+chunks.length+': '+reason)
          }finally{clearTimeout(timer);controllers.delete(ctl)}
        }
      }
    }
  }
module.exports=installPackLoader
