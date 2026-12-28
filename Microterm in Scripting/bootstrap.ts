// Fresh install, explicit re-download and offline mirror upgrade. Microterm supplies the UI, workers
// and WASI shim. Both engine files come from one pinned TinyArm release.
import { Script } from 'scripting'
import { ENTRY, PAGE, ASSETS, WORKERS, WEB_HASH } from './runtimeBundle'
import { t } from './i18n'
const RAM_PATCH = 'ram-profile-v1'
// Packs still stream from the CDN into OPFS unless a local mirror is present.
import { LOCAL_NETWORK_PATCH, patchNetworkMain } from './networkPatch'
import { guardedWorkerExpression, RECOVERY_PATCH } from './snapshotRecovery'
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
  verify: Verify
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

function dirName(p: string): string {
  const i = p.lastIndexOf("/")
  return i <= 0 ? "/" : p.slice(0, i)
}

async function downloadToFile(url:string,dest:string,progress:(s:string)=>void):Promise<void>{
  for(let attempt=0;attempt<3;attempt++){
    let retry=true, data:Data
    try{
      const res=await fetch(url,{headers:{'Accept-Encoding':'gzip','User-Agent':'Mozilla/5.0'},timeout:60})
      if(res.status!==200){
        retry=[408,429,500,502,503,504].includes(res.status)
        try{await res.dataStream.getReader().cancel()}catch{}
        throw Error('HTTP '+res.status)
      }
      const reader=res.dataStream.getReader(), parts:Data[]=[]
      let size=0
      try{
        while(true){const {done,value}=await reader.read();if(done)break
          size+=value.size
          if(size>16*1048576){retry=false;throw Error('Oversize')}
          parts.push(value)
        }
        if(!size)throw Error('Empty')
        data=Data.combine(parts)
      }catch(e){try{await reader.cancel()}catch{};throw e}
    }catch(e){
      if(!retry||attempt===2)throw e
      progress(t('fetchingAgain')+' '+(attempt+1)+'/2 · '+dest.split('/').pop())
      await new Promise<void>(resolve=>setTimeout(()=>resolve(),700*(attempt+1)))
      continue
    }
    FileManager.writeAsDataSync(dest,data)
    return
  }
}

function requirePatch(ok: boolean, label: string): void {
  if (!ok) throw new Error("Unsupported Microterm/TinyARM layout: " + label)
}

function applyPatches(root: string, localPack: boolean, progress: (s: string) => void): string[] {
  const applied: string[] = []
  const entry = entryName(root)
  progress(t('runtimePatch'))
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
    if (main !== before) FileManager.writeAsStringSync(assets + name, main)
  }
  requirePatch(applied.some(p => p.startsWith("worker-search:")), "main worker URL")
  requirePatch(!localPack || applied.some(p => p.startsWith("pack-base:")), "local pack base")

  const file = assets + entry
  FileManager.writeAsStringSync(file, patchDiskMain(FileManager.readAsStringSync(file)))
  applied.push('cpu-worker-search','snapshot-engine-tag','local-wasm',RAM_PATCH,LOCAL_NETWORK_PATCH,RECOVERY_PATCH,
    'jit-mask-tail-call:microterm-worker.js','jit-mask-tail-call:microterm-cpu-worker.js',DISK_PATCH)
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
  const locked:Record<string,string> = {...ASSETS}
  for(const [name,hash] of Object.entries(TINYARM_LOCK.sha256))locked['/tinyarm/'+name]=hash
  const archive=(Script.directory || FileManager.scriptsDirectory+'/Microterm in Scripting')+'/runtime-web.zip'
  if(!FileManager.isFileSync(archive)||digest(archive)!==WEB_HASH)throw Error(t('runtimeHashError')+' runtime-web.zip')
  await FileManager.unzip(archive,root)
  const count=Object.keys(locked).length
  let i=0
  for(const [path,hash] of Object.entries(locked)){
    const dest=root+path, source=opts.siteRoot.replace(/\/+$/, '')+path
    progress(t('runtimeDownload',{index:++i,total:count})+' · '+path.split('/').pop())
    if(FileManager.isFileSync(dest)){
      if(digest(dest)!==hash)throw Error(t('runtimeHashError')+' '+path)
      continue
    }
    FileManager.createDirectorySync(dirName(dest),true)
    let reuse=false
    try{reuse=FileManager.isFileSync(source)&&digest(source)===hash}catch{}
    if(reuse)FileManager.copyFileSync(source,dest)
    else {
      const url=path==='/tinyarm/tinyarm.wasm'||path==='/tinyarm/tinyarm-jit.js'
        ? `https://github.com/${TINYARM_LOCK.repo}/releases/download/${TINYARM_LOCK.tag}/${path.split('/').pop()}`
        : SITE_BASE+path
      try { await downloadToFile(url,dest,progress) } catch { throw Error(t('runtimeFetchError')+' '+path) }
    }
    if(digest(dest)!==hash)throw Error(t('runtimeHashError')+' '+path)
  }
  FileManager.writeAsStringSync(root+'/index.html',PAGE)
  for(const [path,source] of Object.entries(WORKERS)){
    FileManager.writeAsStringSync(root+path,source)
    if(FileManager.readAsStringSync(root+path)!==source)throw Error('Worker write mismatch: '+path)
  }
  const patches=applyPatches(root,opts.localPack,progress)
  requirePatch(entryName(root)===ENTRY,'entry')
  const packBase = opts.localPack ? "/packs" : "https://cdn.microterm.dev/packs"
  const result = { files: count+4, patches, packBase, ms: Date.now() - startedAt }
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

type Verify = (root:string) => Promise<void>
export class MirrorError extends Error {
  constructor(readonly code: string, readonly detail = '') {
    super(t('mirror_'+code)+(detail?' · '+detail:'')+'\n'+t('mirrorHint'))
  }
}
function readMarker(root: string) {
  const path=root+'/bootstrap.json'
  if(!FileManager.existsSync(path))throw new MirrorError('missing')
  try { return JSON.parse(FileManager.readAsStringSync(path)) }
  catch { throw new MirrorError('marker') }
}
function requireHash(path:string, expected:string, label:string){
  try { if(digest(path)===expected)return } catch {}
  throw new MirrorError('integrity',label)
}
function checkMirror(root:string, schema:3|4, m=readMarker(root)):void {
  if(m?.schema!==schema)throw new MirrorError('schema',Number.isSafeInteger(m?.schema)?`schema ${m.schema} → 4`:'schema ?')
  if(m.tinyarm?.repo!==TINYARM_LOCK.repo||m.tinyarm.tag!==TINYARM_LOCK.tag)throw new MirrorError('engine')
  let name:string
  try{name=entryName(root)}catch{throw new MirrorError('integrity','index.html')}
  if(!Array.isArray(m.patches)||m.patches.includes(DISK_PATCH)!==(schema===4))throw new MirrorError('patch',DISK_PATCH)
  for(const k of [RECOVERY_PATCH,LOCAL_NETWORK_PATCH,RAM_PATCH,'worker-search:'+name]){
    if(!m.patches.includes(k))throw new MirrorError('patch',k.split(':')[0])
  }
  for(const [file,sha] of Object.entries(TINYARM_LOCK.sha256)){
    if(m.tinyarm.sha256?.[file]!==sha)throw new MirrorError('engine',file)
    requireHash(root+'/tinyarm/'+file,sha,file)
  }
  const paths=['/index.html','/assets/'+name,'/tinyarm/microterm-worker.js','/tinyarm/microterm-cpu-worker.js','/tinyarm/opfs-disk-worker.js']
  if(!Array.isArray(m.core)||m.core.length!==paths.length)throw new MirrorError('marker')
  paths.forEach((p,i)=>requireHash(root+p,m.core[i],i===1?'main.js':p.split('/').pop()!))
  if(name===ENTRY)for(const [path,hash] of Object.entries(ASSETS)){
    if(path==='/assets/'+name)continue
    requireHash(root+path,hash,path.split('/').pop()!)
  }
}
export function validateMirror(root:string){checkMirror(root,4)}
export function inspectMirror(root:string):'empty'|'migrate'|'ready'{
  if(!FileManager.existsSync(root+'/bootstrap.json')&&
     !['/index.html','/assets','/tinyarm'].some(p=>FileManager.existsSync(root+p))){
    if(FileManager.existsSync(root+'.bootstrap-previous'))throw new MirrorError('interrupted')
    return 'empty'
  }
  const m=readMarker(root),schema=m?.schema===3?3:4
  checkMirror(root,schema,m)
  return schema===3?'migrate':'ready'
}
// Called only with exclusive ownership. If both names exist, never overwrite
// either: keep the old copy until the current/replacement root has passed checks.
export function recoverBootstrap(root:string){
  const previous=root+'.bootstrap-previous'
  if(!FileManager.existsSync(root)&&FileManager.existsSync(previous))FileManager.renameSync(previous,root)
}
function stagePath(root:string){
  const stage=root+'.bootstrap-'+Date.now()+'-'+Math.random().toString(36).slice(2)
  if(FileManager.existsSync(stage)||FileManager.existsSync(stage+'-backup'))throw Error(t('runtimeBusy'))
  return stage
}
export function archivePrevious(root:string){
  const previous=root+'.bootstrap-previous'
  if(FileManager.existsSync(previous))FileManager.renameSync(previous,stagePath(root)+'-backup')
}
function activateMirror(root:string,stage:string,replacing:boolean):string|undefined{
  validateMirror(stage)
  const previous=root+'.bootstrap-previous'
  archivePrevious(root)
  if(replacing)FileManager.renameSync(root,previous)
  let moved=false
  try{
    FileManager.renameSync(stage,root)
    moved=true
    validateMirror(root)
  }catch(e){
    try{
      if(moved)FileManager.renameSync(root,stage+'-failed')
      if(replacing)FileManager.renameSync(previous,root)
    }catch{throw new MirrorError('interrupted')}
    throw e
  }
  if(!replacing)return undefined
  const backup=stage+'-backup'
  try{FileManager.renameSync(previous,backup);return backup}catch{return previous}
}

export async function upgradeDiskMirror(root:string,verify:Verify){
  const marker=readMarker(root)
  checkMirror(root,3,marker)
  const stage=stagePath(root)
  try{
    FileManager.copyFileSync(root,stage)
    checkMirror(stage,3,marker)
    try{applyDiskPatches(stage,marker.patches)}catch{throw new MirrorError('patch',DISK_PATCH)}
    finishMirror(stage,marker)
    await verify(stage)
    activateMirror(root,stage,true)
  }finally{if(FileManager.existsSync(stage))FileManager.removeSync(stage)}
}

export async function runBootstrap(opts: BootstrapOptions): Promise<BootstrapResult> {
  const root = opts.siteRoot.replace(/\/+$/, "")
  if (!root) throw new Error("Missing site root")
  recoverBootstrap(root)
  const stage = stagePath(root)
  FileManager.createDirectorySync(stage, true)
  try {
    const result = await buildSite(opts, stage)
    opts.onProgress?.(t('runtimePreserve'))
    // Preserve the bridge, offline packs and any other non-mirror entries.
    // Do not mix stale assets or workers into the newly verified mirror.
    const replacing = FileManager.existsSync(root)
    if (replacing) {
      for (const entry of FileManager.readDirectorySync(root)) {
        const name = entry.split("/").pop() || entry
        if (name === "assets" || name === "tinyarm" || isAllowedPath("/" + name) || name === "bootstrap.json") continue
        FileManager.copyFileSync(root + "/" + name, stage + "/" + name)
      }
    }
    await opts.verify(stage)
    const backup = activateMirror(root, stage, replacing)
    if (backup) result.backup = backup
    return result
  } finally {
    if (FileManager.existsSync(stage)) FileManager.removeSync(stage)
  }
}
