// Fresh install, explicit re-download and offline mirror upgrade. Microterm supplies the UI, workers
// and WASI shim. Both engine files come from one pinned TinyArm release.
import { patchRamWorker } from './ramProfile'
import { t } from './i18n'
const RAM_PATCH = 'ram-profile-v1'
// Packs still stream from the CDN into OPFS unless a local mirror is present.
import { LOCAL_NETWORK_PATCH, patchNetworkMain, patchNetworkWorker } from './networkPatch'
import { guardedWorkerExpression, patchRecoveryWorker, RECOVERY_PATCH } from './snapshotRecovery'
import { patchDiskMain, patchDiskWorker, patchDiskVm, DISK_PATCH } from './diskSafety'
declare function fetch(input: string, init?: any): Promise<any>

const SITE_BASE = "https://microterm.dev"

// Upgrade as a unit. Hashes cover the exact bytes served locally, including JS.
const TINYARM_LOCK = {
  repo: "thomfang/tinyarm",
  tag: "tracked-af94129bddb6b7de061b1c6a04652c6a920c4620",
  sha256: {
    "tinyarm.wasm": "7aefe200fd096e95d081fa3103ea74332fb61fb5dcb5e604aea6dc27d6dfbc19",
    "tinyarm-jit.js": "2b16d15405cbbf9035e1830e53e7517d331b58be02c4f0e4c216ea2b752fd3b2",
  },
} as const

export interface BootstrapResult {
  files: number
  patches: string[]
  packBase: string
  ms: number
  backup?: string
}

export interface BootstrapOptions {
  siteRoot: string
  packId: string
  localPack: boolean
  onProgress?: (text: string) => void
}

function isAllowedPath(p: string): boolean {
  if (p === "/" || p === "/index.html") return true
  if (p.startsWith("/assets/") || p.startsWith("/tinyarm/")) return true
  return ["/manifest.json", "/favicon.ico", "/favicon-16x16.png", "/favicon-32x32.png"].includes(p)
}

function normalizePath(p: string): string {
  const parts: string[] = []
  for (const part of p.split(/[?#]/)[0].split("/")) {
    if (!part || part === ".") continue
    if (part === "..") parts.pop()
    else parts.push(part)
  }
  return "/" + parts.join("/")
}

function dirName(p: string): string {
  const i = p.lastIndexOf("/")
  return i <= 0 ? "/" : p.slice(0, i)
}

function collectRefs(text: string, filePath: string): string[] {
  const out = new Set<string>()
  const dir = dirName(filePath)
  const absRe = /[(\\[{`"'](\/(?:assets|tinyarm)\/[A-Za-z0-9_@%+=,./~-]+)/g
  let m: RegExpExecArray | null
  while ((m = absRe.exec(text))) out.add(normalizePath(m[1]))
  const relRe = /[(\\[{`"'](\.{1,2}\/[A-Za-z0-9_@%+=,./~-]+\.(?:js|mjs|wasm|json|gz|css|png|ttf|otf|woff2|svg))/g
  while ((m = relRe.exec(text))) out.add(normalizePath(dir + "/" + m[1]))
  if (/\.html$/i.test(filePath)) {
    const attrRe = /(?:src|href)=["'](\/[^"'#?]+)["']/g
    while ((m = attrRe.exec(text))) out.add(normalizePath(m[1]))
  }
  return Array.from(out).filter(isAllowedPath)
}

async function downloadToFile(url: string, dest: string): Promise<number> {
  const res = await fetch(url, { headers: { "Accept-Encoding": "gzip", "User-Agent": "Mozilla/5.0" } })
  if (!res.ok) throw new Error("HTTP " + res.status + " for " + url)
  const buf = new Uint8Array(await res.arrayBuffer())
  if (!buf.length) throw new Error("Empty download: " + url)
  FileManager.createDirectorySync(dirName(dest), true)
  FileManager.writeAsBytesSync(dest, buf)
  return buf.length
}

function requirePatch(ok: boolean, label: string): void {
  if (!ok) throw new Error("Unsupported Microterm/TinyARM layout: " + label)
}

// WebKit 325447 / 330158: gate only CAP_TAIL_CALL on affected iOS versions.
// Mask the worker-side JIT interface, not the signed-off Release JS itself.
const MASK_TAIL_CALL = `
if (/[?&]mt_td=1(?:&|$)/.test(self.location.search)) {
  const CAP_TAIL_CALL = 1 << 2;
  const caps = TinyArmJitHost.prototype.caps;
  TinyArmJitHost.prototype.caps = function () { return caps.call(this) & ~CAP_TAIL_CALL; };
}`

function applyPatches(root: string, localPack: boolean, progress: (s: string) => void): string[] {
  const applied: string[] = []
  const entry = entryName(root)
  progress('Patching ' + entry)
  const assets = root + "/assets/"
  {
    const name = entry
    const before = FileManager.readAsStringSync(assets + name)
    let main = before.replace(/new Worker\(`(\/tinyarm\/microterm-worker\.js(?:\?[-\w=&.]+)?)`\)/g, (_, url: string) => {
      const sep = url.includes("?") ? "&" : "?"
      applied.push("worker-search:" + name)
      const expr = "new Worker(`" + url + "${/[?&]mt_td=1(?:&|$)/.test(location.search)?'" + sep + "mt_td=1':''}`)"
      return guardedWorkerExpression(expr)
    })
    if (localPack && main.includes("`https://cdn.microterm.dev/packs`")) {
      main = main.replace("`https://cdn.microterm.dev/packs`", "`/packs`")
      applied.push("pack-base:" + name)
    }
    main = patchNetworkMain(main)
    progress('Writing ' + name)
    if (main !== before) FileManager.writeAsStringSync(assets + name, main)
  }
  requirePatch(applied.some(p => p.startsWith("worker-search:")), "main worker URL")
  requirePatch(!localPack || applied.some(p => p.startsWith("pack-base:")), "local pack base")

  const arm = root + "/tinyarm/"
  progress('Checking JIT')
  const jit = FileManager.readAsStringSync(arm + "tinyarm-jit.js")
  requirePatch(jit.includes("const CAP_TAIL_CALL = 1 << 2;") && jit.includes("tinyarm_jit_caps: () => this.caps()"), "JIT caps")
  for (const name of ["microterm-worker.js", "microterm-cpu-worker.js"]) {
    progress('Patching ' + name)
    const path = arm + name
    let s = FileManager.readAsStringSync(path)
    const jitImport = /importScripts\('\.\/tinyarm-jit\.js'(?: \+ (?:VERSION|self\.location\.search))?\);/
    requirePatch(jitImport.test(s), name + " JIT import")
    s = s.replace(jitImport, line => line + MASK_TAIL_CALL)
    if (name === "microterm-worker.js") {
      // Current Microterm already forwards ?v=... to CPU workers. Older builds did not.
      const cpu = /new Worker\('\.\/microterm-cpu-worker\.js'(?: \+ (?:VERSION|self\.location\.search))?\)/
      requirePatch(cpu.test(s), "CPU worker URL")
      s = s.replace(cpu, "new Worker('./microterm-cpu-worker.js' + self.location.search)")
      applied.push("cpu-worker-search")

      // Keep the existing pack, disk, RAM, SMP and network checks. The loopback
      // server has no ETag: byte length alone must never authorize old snapshots.
      const tag = [TINYARM_LOCK.repo, TINYARM_LOCK.tag, ...Object.values(TINYARM_LOCK.sha256)].join(":")
      const meta = /(snapshotMetaTemplate = \{[^}]*?\n\s*)wasmTag,/
      requirePatch(meta.test(s) && s.includes("snapMeta.wasmTag === snapshotMetaTemplate.wasmTag &&"), "snapshot identity")
      s = s.replace(meta, (_, prefix: string) => prefix + "wasmTag: " + JSON.stringify(tag + ":") + " + wasmTag,")
      applied.push("snapshot-engine-tag")
      // Do not let a page-provided URL bypass the verified local binary.
      const wasm = "compileWasmWithTag(message.wasmUrl || '/tinyarm/tinyarm.wasm', cacheMode)"
      requirePatch(s.includes(wasm), "WASM URL")
      s = s.replace(wasm, "compileWasmWithTag('/tinyarm/tinyarm.wasm', cacheMode)")
      applied.push("local-wasm")
      s = patchNetworkWorker(patchRecoveryWorker(patchRamWorker(s)))
      applied.push(RAM_PATCH)
      applied.push(LOCAL_NETWORK_PATCH)
      applied.push(RECOVERY_PATCH)
    }
    // The fork handles clock rebasing. Leave WASI and both monotonic clocks alone.
    FileManager.writeAsStringSync(path, s)
    applied.push("jit-mask-tail-call:" + name)
  }
  return applied
}

// Both paths start here with the complete 3.0 patch set already on disk.
function applyDiskPatches(root: string, patches: string[]): void {
  function patch(path: string, transform: (source: string) => string) {
    const before = FileManager.readAsStringSync(root + path)
    const after = transform(before)
    requirePatch(typeof after === 'string' && after.length > 0 && after !== before, path)
    FileManager.writeAsStringSync(root + path, after)
    if (FileManager.readAsStringSync(root + path) !== after) throw Error('Patch write mismatch: ' + path)
  }
  patch('/assets/' + entryName(root), patchDiskMain)
  patch('/tinyarm/opfs-disk-worker.js', patchDiskWorker)
  patch('/tinyarm/microterm-worker.js', patchDiskVm)
  patches.push(DISK_PATCH)
}

async function buildSite(opts: BootstrapOptions, root: string): Promise<BootstrapResult> {
  const startedAt = Date.now()
  const progress = (t: string) => { try { opts.onProgress?.(t) } catch (_) {} }
  const seen = new Set<string>()
  FileManager.createDirectorySync(root + '/tinyarm', true)
  for (const [name, expected] of Object.entries(TINYARM_LOCK.sha256)) {
    const logical = "/tinyarm/" + name
    progress('Downloading and verifying ' + TINYARM_LOCK.repo + '\n' + name)
    await downloadToFile(`https://github.com/${TINYARM_LOCK.repo}/releases/download/${TINYARM_LOCK.tag}/${name}`, root + logical)
    const actual = Crypto.sha256(FileManager.readAsDataSync(root + logical)).toHexString().toLowerCase()
    if (actual !== expected) throw new Error(`SHA-256 mismatch for ${name}: expected ${expected}, received ${actual}`)
    seen.add(logical)
  }

  const queue = ["/", "/tinyarm/microterm-worker.js", "/tinyarm/microterm-cpu-worker.js", "/tinyarm/browser_wasi_shim/index.js"]
  while (queue.length) {
    const p = queue.shift() as string
    const logical = p === "/" ? "/index.html" : p
    if (seen.has(logical)) continue
    // Refuse aliases as well (case-insensitive filesystem). Never fetch either
    // Release asset through the Microterm crawler, even with a version query.
    if (/\/(?:tinyarm\.wasm|tinyarm-jit\.js)$/i.test(logical)) throw new Error("Unexpected engine path: " + logical)
    seen.add(logical)
    progress("Downloading site files (" + seen.size + ")\n" + logical)
    const dest = root + logical
    const size = await downloadToFile(SITE_BASE + p, dest)
    if (/\.(html|js|mjs|css|json|txt|svg)$/i.test(logical) && size < 4 * 1024 * 1024) {
      const text = FileManager.readAsStringSync(dest)
      for (const ref of collectRefs(text, logical)) if (!seen.has(ref)) queue.push(ref)
    }
  }

  progress("Patching site files...")
  const patches = applyPatches(root, opts.localPack, progress)
  applyDiskPatches(root, patches)
  progress('Checking entry and workers...')
  const packBase = opts.localPack ? "/packs" : "https://cdn.microterm.dev/packs"
  const result = { files: seen.size, patches, packBase, ms: Date.now() - startedAt }
  finishMirror(root, { site: SITE_BASE, tinyarm: TINYARM_LOCK, packId: opts.packId, ...result })
  return result
}

function entryName(root: string) {
  const html = FileManager.readAsStringSync(root + '/index.html')
  const entries = Array.from(html.matchAll(/<script\b[^>]*\bsrc=["']\/assets\/(main-[\w-]+\.js)["']/gi))
  if (entries.length !== 1) throw Error('Unexpected Microterm entry')
  return entries[0][1]
}
function digest(path: string) {
  return Crypto.sha256(FileManager.readAsDataSync(path)).toHexString().toLowerCase()
}
function coreHashes(root: string) {
  const paths = ['/index.html','/assets/' + entryName(root),'/tinyarm/microterm-worker.js','/tinyarm/microterm-cpu-worker.js','/tinyarm/opfs-disk-worker.js']
  return paths.map(p => digest(root + p))
}
function finishMirror(root: string, metadata: BootstrapResult & { site: string; tinyarm: typeof TINYARM_LOCK; packId: string }): void {
  const marker = { ...metadata, schema: 4, core: coreHashes(root), completedAt: Date.now() }
  FileManager.writeAsStringSync(root + '/bootstrap.json', JSON.stringify(marker, null, 2))
  validateMirror(root)
}

function readMarker(root: string) {
  try {
    return JSON.parse(FileManager.readAsStringSync(root + '/bootstrap.json'))
  } catch (e) { throw Error(t('errMirrorVersion') + ' (' + String(e) + ')') }
}

function checkMirror(root: string, schema: 3 | 4, m = readMarker(root)): void {
  try {
    if (m?.schema !== schema || m.tinyarm?.repo !== TINYARM_LOCK.repo || m.tinyarm.tag !== TINYARM_LOCK.tag ||
        !Array.isArray(m.patches) || m.patches.includes(DISK_PATCH) !== (schema === 4) ||
        ![RECOVERY_PATCH, LOCAL_NETWORK_PATCH, RAM_PATCH, 'worker-search:' + entryName(root)].every(k => m.patches.includes(k))) throw Error('version')
    for (const [name, sha] of Object.entries(TINYARM_LOCK.sha256)) {
      if (m.tinyarm.sha256?.[name] !== sha || digest(root + '/tinyarm/' + name) !== sha) throw Error(name)
    }
    if (JSON.stringify(m.core) !== JSON.stringify(coreHashes(root))) throw Error('core')
  } catch (e) { throw Error(t('errMirrorVersion') + ' (' + String(e) + ')') }
}

export function validateMirror(root: string): void {
  checkMirror(root, 4)
}

// Recover an interruption between the two same-volume renames, before the
// session creates sandbox.html. A version change alone never triggers a rebuild.
export function recoverBootstrap(root: string): void {
  const previous = root + ".bootstrap-previous"
  if (!FileManager.existsSync(root) && FileManager.existsSync(previous)) FileManager.renameSync(previous, root)
}

function stagePath(root: string): string {
  const stage = root + '.bootstrap-' + Date.now() + '-' + Math.random().toString(36).slice(2)
  if (FileManager.existsSync(stage)) throw Error('Bootstrap stage already exists: ' + stage)
  return stage
}

function activateMirror(root: string, stage: string, replacing: boolean): string | undefined {
  const previous = root + '.bootstrap-previous'
  if (FileManager.existsSync(previous)) throw Error('Unresolved bootstrap backup: ' + previous)
  if (replacing) FileManager.renameSync(root, previous)
  try {
    FileManager.renameSync(stage, root)
  } catch (e) {
    if (replacing) FileManager.renameSync(previous, root)
    throw e
  }
  if (!replacing) return undefined
  const backup = stage + '-backup'
  try { FileManager.renameSync(previous, backup); return backup }
  catch (_) { return previous }
}

// Call after recoverBootstrap, before starting any site writers. Never fetch or
// reapply 3.0 patches. An existing root without a readable marker is unknown.
export function upgradeDiskMirror(root: string): void {
  root = root.replace(/\/+$/, '')
  if (!root) throw Error('Missing site root')
  if (!FileManager.existsSync(root)) return
  const marker = readMarker(root)
  if (marker?.schema === 4) return
  checkMirror(root, 3, marker)

  const stage = stagePath(root)
  try {
    // Copy the directory as a unit, including packs and non-mirror entries.
    FileManager.copyFileSync(root, stage)
    // Check the copied bytes against the original hashes before replacing them.
    checkMirror(stage, 3, marker)
    applyDiskPatches(stage, marker.patches)
    finishMirror(stage, marker)
    activateMirror(root, stage, true)
  } finally {
    if (FileManager.existsSync(stage)) FileManager.removeSync(stage)
  }
}

export async function runBootstrap(opts: BootstrapOptions): Promise<BootstrapResult> {
  const root = opts.siteRoot.replace(/\/+$/, "")
  if (!root) throw new Error("Missing site root")
  recoverBootstrap(root)
  const stage = stagePath(root)
  FileManager.createDirectorySync(stage, true)
  try {
    const result = await buildSite(opts, stage)
    opts.onProgress?.('Preserving local files...')
    // Preserve the bridge, offline packs and any other non-mirror entries.
    // Do not mix stale assets or workers into the newly verified mirror.
    const replacing = FileManager.existsSync(root)
    if (replacing) {
      for (const entry of FileManager.readDirectorySync(root)) {
        const name = entry.split("/").pop() || entry
        if (name === "assets" || name === "tinyarm" || isAllowedPath("/" + name) || name === "bootstrap.json") continue
        opts.onProgress?.('Preserving ' + name)
        FileManager.copyFileSync(root + "/" + name, stage + "/" + name)
      }
    }
    const backup = activateMirror(root, stage, replacing)
    if (backup) result.backup = backup
    return result
  } finally {
    if (FileManager.existsSync(stage)) FileManager.removeSync(stage)
  }
}
