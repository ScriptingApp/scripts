// RC2 Alpine mirror. A complete manual mirror needs no marker. For a partial
// pre-download, use packs/alpine-arm64-ios.preload/ with the same relative paths.
declare const fetch: typeof import('scripting').fetch

import {t} from './i18n'
const PACK = 'alpine-arm64-ios'
const BASE = 'https://cdn.microterm.dev/packs/alpine-arm64-ios/'
const VERSION = '20261224204303-d86b003'
const MANIFEST = {
  file: 'manifest.json',
  sha256: 'c89a522f850e6fb5ce0fe92cf16d47443419ce41945a2cb644a4cec6c5ef912c',
}

type Part = { file: string; bytes?: number; sha256: string; raw?:number; rawHash?:string }
type Progress = (message: string) => void
const pending = new Map<string, Promise<void>>()

function packRoot(site: string): string {
  const root = site.replace(/\/+$/, '')
  if (!root) throw Error('Missing site root')
  return root + '/packs/' + PACK
}

function checkSize(part: Part, size: number): void {
  if (part.bytes === undefined ? size > 65536 : size !== part.bytes && size !== part.raw) {
    throw Error(`${part.file}: expected ${part.bytes ?? 'at most 65536'} bytes, got ${size}`)
  }
}

function verified(root: string, part: Part): Data {
  const path = root + '/' + part.file
  if (!FileManager.isFileSync(path)) throw Error('Missing Alpine file: ' + part.file)
  checkSize(part, Number(FileManager.statSync(path).size))
  const data = FileManager.readAsDataSync(path)
  checkSize(part, data.size)
  const actual = Crypto.sha256(data).toHexString().toLowerCase()
  if (actual !== (part.raw && data.size===part.raw ? part.rawHash : part.sha256)) throw Error(`SHA-256 mismatch for ${part.file}: expected ${part.sha256}, got ${actual}`)
  return data
}

function parts(root: string): Part[] {
  // Parse the same bytes we hashed. Never resolve an arbitrary manifest URL.
  const m = JSON.parse(verified(root, MANIFEST).toRawString() || '')
  const r = m.rootfs
  if (m.schemaVersion !== 2 || m.id !== PACK || m.version !== VERSION || m.compression !== 'brotli' ||
      !Array.isArray(r.chunks) || r.chunks.length !== 6) throw Error('Unsupported Alpine manifest')

  // The extensionless config has no wire hash. Store the decoded 261 bytes;
  // only the kernel and rootfs files are served with Content-Encoding: br.
  const config = m.config
  if (config.file !== VERSION + '/config' || config.bytes !== 261) throw Error('Invalid Alpine config')
  const files: Part[] = [{ file: config.file, bytes: config.bytes, sha256: config.sha256 }]
  function addBr(entry: {file: string; compressedBytes: number; wireSha256: string; uncompressedBytes:number; sha256:string}, name: string) {
    const file = VERSION + '/' + name
    if (entry.file !== file || !Number.isSafeInteger(entry.compressedBytes) || entry.compressedBytes <= 0 ||
        !/^[a-f0-9]{64}$/.test(entry.wireSha256)) throw Error('Invalid Alpine entry: ' + file)
    files.push({ file, bytes: entry.compressedBytes, sha256: entry.wireSha256,raw:entry.uncompressedBytes,rawHash:entry.sha256 })
  }
  addBr(m.kernel, 'bzImage.br')
  let offset = 0, wire = 0
  for (const [i, chunk] of r.chunks.entries()) {
    if (chunk.index !== i || chunk.offset !== offset) throw Error('Invalid Alpine chunk: ' + i)
    addBr(chunk, `rootfs-${String(i).padStart(3, '0')}.bin.br`)
    offset += chunk.uncompressedBytes
    wire += chunk.compressedBytes
  }
  if (offset !== r.totalBytes || wire !== r.compressedTotalBytes) throw Error('Invalid Alpine rootfs lengths')
  return files
}

function validate(root: string): void {
  for (const part of parts(root)) verified(root, part)
}

export function alpineInstalled(site: string): boolean {
  try { validate(packRoot(site)); return true } catch (_) { return false }
}

async function download(part: Part): Promise<Data> {
  const url = BASE + part.file
  const headers: Record<string, string> = { 'Accept-Encoding': 'identity', 'Cache-Control': 'no-transform' }
  const res = await fetch(url, { headers, timeout: 120, handleRedirect: async () => null })
  const reader = res.dataStream.getReader()
  try {
    if (res.url !== url) throw Error('Unexpected Alpine response URL: ' + res.url)
    if (res.status !== 200) throw Error(`HTTP ${res.status}: ${part.file}`)
    // Content-Length may describe the encoded response, not fetch's output.
    // Bound the actual stream even if the transport silently inflates a chunk.
    const chunks: Data[] = []
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.size
      if (size > (part.raw ?? part.bytes ?? 65536)) {
        checkSize(part, size)
      }
      chunks.push(value)
    }
    checkSize(part, size)
    if (!size) throw Error('Empty Alpine response: ' + part.file)
    return Data.combine(chunks)
  } catch (e) {
    try { await reader.cancel() } catch (_) {}
    throw e
  }
}

async function stageFile(root: string, stage: string, part: Part, progress:Progress): Promise<void> {
  const source = root + '.preload/' + part.file
  const dest = stage + '/' + part.file
  if (FileManager.existsSync(source)) {
    if (!FileManager.isFileSync(source)) throw Error('Invalid Alpine preload: ' + source)
    checkSize(part, Number(FileManager.statSync(source).size))
    FileManager.writeAsDataSync(dest, FileManager.readAsDataSync(source))
  } else {
    for(let attempt=0;attempt<3;attempt++){
      let bytes:Data
      try{bytes=await download(part)}catch(e){
        const msg=String(e),status=msg.match(/HTTP (\d+)/)
        if(attempt===2||msg.includes('Unexpected Alpine response URL')||status&&![408,429,500,502,503,504].includes(Number(status[1])))throw e
        progress(t('fetchingAgain')+' '+(attempt+1)+'/2 · '+part.file)
        await new Promise<void>(resolve=>setTimeout(()=>resolve(),700*(attempt+1)))
        continue
      }
      FileManager.writeAsDataSync(dest,bytes)
      return
    }
  }
}

function useExisting(root: string): boolean {
  if (!FileManager.existsSync(root)) return false
  try { validate(root) } catch (e) {
    throw Error(`Existing Alpine pack left untouched. Repair it or move it aside before retrying: ${root}\n${e}`)
  }
  return true
}

async function install(root: string, progress: Progress): Promise<void> {
  if (useExisting(root)) return
  const stage = root + '.install-' + Date.now() + '-' + Math.random().toString(36).slice(2)
  if (FileManager.existsSync(stage)) throw Error('Alpine stage already exists: ' + stage)
  FileManager.createDirectorySync(stage, true)
  try {
    progress('Alpine: manifest.json')
    await stageFile(root, stage, MANIFEST,progress)
    const files = parts(stage)
    FileManager.createDirectorySync(stage + '/' + VERSION, true)
    for (const [i, part] of files.entries()) {
      progress(`Alpine ${i + 1}/${files.length}: ${part.file}`)
      await stageFile(root, stage, part,progress)
      verified(stage, part)
    }
    // A different session may have completed while we were downloading.
    if (!useExisting(root)) FileManager.renameSync(stage, root)
  } finally {
    if (FileManager.existsSync(stage)) FileManager.removeSync(stage)
  }
}

export async function ensureAlpine(site: string, progress: (message: string) => void): Promise<void> {
  const root = packRoot(site)
  const active = pending.get(root)
  if (active) return active
  const job = Promise.resolve().then(() => install(root, message => { try { progress(message) } catch (_) {} }))
  pending.set(root, job)
  try { await job } finally { pending.delete(root) }
}
