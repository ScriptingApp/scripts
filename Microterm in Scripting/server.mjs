// Microterm local static server for Scripting's Node runtime.
// Usage: Node.start("server.mjs", { args: [port, siteRoot] })
// Serves the patched Microterm static mirror with COOP/COEP headers (crossOriginIsolated)
// and Brotli Content-Encoding for the local pack mirror.
import net from 'node:net'
import fs from 'node:fs'

const PORT = Number(process.argv[2] || 18900)
const ROOT = String(process.argv[3] || '')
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
    const isBr = relPath.startsWith(BR_PREFIX) && !relPath.endsWith('/manifest.json')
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
    if (p.startsWith('/assets/') || p.startsWith('/tinyarm/')) {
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
    const pathOnly = target.split('?')[0]
    if (pathOnly === '/__ping') {
      sendText(socket, method, '200 OK', 'ok')
      return
    }
    if (pathOnly === '/__stop') {
      sendText(socket, method, '200 OK', 'stopping')
      try { server.close() } catch (_) {}
      setTimeout(() => process.exit(0), 50)
      return
    }
    console.log('REQ', method, target)
    handle(socket, method, target, headers)
  })
  socket.on('error', () => {})
})

server.on('error', (e) => {
  console.log('SERVER ERROR', e && e.message, e && e.code)
  process.exit(1)
})

server.listen(PORT, () => {
  console.log('LISTENING', PORT, ROOT)
})
