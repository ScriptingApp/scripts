import {workspaceFiles} from './workspaceFiles'
import {mountWorkspace} from './workspaceBridge'
import type {nativeIO} from './workspaceIO'
import {assertActive,current,directory,checkGeneration} from './generation'
import {workspaceLocation} from './workspaceLocation'
import {BeforeSubmission,ExecBudget} from './execBudget'
import {readReceipt,unknown,checkId,type CommandReceipt} from './commandResult'
import {requireSetup} from './setupState'
import { DEBIAN,ALPINE,choosePack,selectedPack } from './distro'
import { ensureAlpine } from './alpine'
import { resources } from './resources'
// Microterm VM session: local Node server + WebViewController + OPFS workspace bridge + guest daemon.
// Used both for the interactive fullscreen UI and for the headless ScriptSession service.

import {
  SANDBOX_DIR,
  b64ToText,
  clearPackCache,
  deleteSnapshots,
  sandboxCall,
  textToB64,
  wsDelete,
  wsList,
  wsReadB64,
  wsReadText,
  wsStat,
  wsWriteMany,
  wsWriteText,
} from "./sandbox"
import { fakeIPEnabled } from './fakeIP'
import { attachLocalNetwork } from './localNetwork'
import { freeMiB } from './diskSpace'
import { recoverBootstrap, runBootstrap, inspectMirror, upgradeDiskMirror, archivePrevious, MirrorError } from "./bootstrap"
import { RECOVERY_PATCH, recoveryBridge, recoverOnce, waitForRestore } from './snapshotRecovery'
import { t } from "./i18n"
import { WEBUI_SCRIPT, WEBUI_AUDIO_SCRIPT } from "./webui"

declare function fetch(input: string, init?: any): Promise<any>

export const DATA_ROOT = FileManager.appGroupDocumentsDirectory + "/microterm-local"
export const SITE_ROOT = DATA_ROOT + "/site"
export const BOOTSTRAP_MARKER = SITE_ROOT + "/bootstrap.json"
export const DEFAULT_PORT = 18920
export const DEFAULT_PACK = "debian-arm64-ios"

const SANDBOX_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Microterm Sandbox Bridge</title>
</head>
<body style="margin:0;background:#08090b;color:#b3bccb;font:13px/1.5 -apple-system,system-ui,sans-serif">
<div id="st" style="padding:16px">Microterm Sandbox Bridge</div>
</body>
</html>
`

// Guest-side command executor: polls /workspace/.microterm-sbx/inbox/*.cmd and runs them.
// It also keeps the guest clock/timezone aligned with the device, using the
// /workspace/.microterm-sbx/hosttime file the host refreshes (epoch seconds + IANA zone).
const DAEMON_LINES = [
  "#!/bin/sh",
  "SBX=/workspace/.microterm-sbx",
  'mkdir -p "$SBX/inbox" "$SBX/out" "$SBX/work" 2>/dev/null',
  // One daemon per boot; and drop the login-shell boot-script gate so the next cold boot runs the loader again.
  'BOOTID=$(cat /proc/sys/kernel/random/boot_id 2>/dev/null || echo unknown)',
  'OLDID=""; OLDPID=""',
  'if [ -f "$SBX/daemon.pid" ]; then read -r OLDID OLDPID < "$SBX/daemon.pid" 2>/dev/null || true; fi',
  'if [ -n "$OLDPID" ] && [ "$OLDID" = "$BOOTID" ] && kill -0 "$OLDPID" 2>/dev/null; then exit 0; fi',
  'echo "$BOOTID $$" > "$SBX/daemon.pid" 2>/dev/null || true',
  'sudo -n rm -f /tmp/.microterm-boot-script.done 2>/dev/null || true',
  // systemd-logind takes ~50 s to start under emulation and is not needed here: mask it once (next boots ~10 s faster).
  'if [ ! -L /etc/systemd/system/systemd-logind.service ]; then sudo -n ln -sf /dev/null /etc/systemd/system/systemd-logind.service 2>/dev/null || true; fi',
  'LAST_HT=""',
  'LAST_TZ=""',
  "sync_clock() {",
  '  [ -f "$SBX/hosttime" ] || return 0',
  '  HT=""; TZ2=""',
  '  { IFS= read -r HT; IFS= read -r TZ2; } < "$SBX/hosttime" 2>/dev/null',
  "  case \"$HT\" in ''|*[!0-9]*) return 0;; esac",
  '  if [ -n "$TZ2" ] && [ "$TZ2" != "$LAST_TZ" ] && [ -f "/usr/share/zoneinfo/$TZ2" ]; then',
  '    sudo -n ln -sf "/usr/share/zoneinfo/$TZ2" /etc/localtime 2>/dev/null || true',
  '    LAST_TZ="$TZ2"',
  '  fi',
  '  if [ "$HT" != "$LAST_HT" ]; then',
  '    NOW=$(date -u +%s 2>/dev/null || echo 0)',
  '    DIFF=$((HT - NOW))',
  '    [ "$DIFF" -lt 0 ] && DIFF=$((-DIFF))',
  '    if [ "$DIFF" -gt 1 ]; then',
  '      sudo -n date -u -s "@$HT" >/dev/null 2>&1 || true',
  '    fi',
  '    LAST_HT="$HT"',
  '  fi',
  '  return 0',
  "}",
  "while true; do",
  "  sync_clock",
  '  for f in "$SBX"/inbox/*.cmd; do',
  '    [ -e "$f" ] || continue',
  "    id=${f##*/}",
  "    id=${id%.cmd}",
  '    cp "$f" "$SBX/work/$id.sh" 2>/dev/null || continue',
  '    rm -f "$f" 2>/dev/null || true',
  '    date +%s > "$SBX/pick" 2>/dev/null || true',
  '    ( cd /workspace 2>/dev/null || cd /; /bin/sh "$SBX/work/$id.sh" > "$SBX/out/$id.out" 2>&1; echo $? > "$SBX/out/$id.rc"; date +%s > "$SBX/done" 2>/dev/null ) &',
  "  done",
  "  sleep 0.4",
  "done",
]

/** IANA zone name of the device (for the guest timezone). */
export function deviceTimeZone(): string {
  try {
    const tz = (Intl as any).DateTimeFormat().resolvedOptions().timeZone
    if (typeof tz === "string" && tz.length > 0 && tz.length < 64) return tz
  } catch (_) {}
  return "UTC"
}

/** Guest hosttime file content: UTC epoch seconds, then the device IANA timezone. */
export function buildHostTimeText(): string {
  return String(Math.floor(Date.now() / 1000)) + "\n" + deviceTimeZone() + "\n"
}

export function buildDaemonScript(box=SANDBOX_DIR): string {
  return DAEMON_LINES.join("\n").replace("SBX=/workspace/.microterm-sbx","SBX=/workspace/"+box) + "\n"
}

/**
 * Content-addressed daemon script name. The guest keeps the script it runs open
 * for the whole boot (`sh daemon.sh`), and OPFS refuses to rewrite/delete a file
 * another context still holds (InvalidStateError / NoModificationAllowedError),
 * so every distinct script version gets its own file instead of being rewritten.
 */
export function daemonFileName(box=SANDBOX_DIR): string {
  const s = buildDaemonScript(box)
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0
  }
  return "daemon-" + h.toString(16).padStart(8, "0") + ".sh"
}

/**
 * Write the content-addressed daemon script unless it is already there. A stale
 * OPFS lock on an identical file must not block the session.
 */
async function ensureDaemonScript(wv: any,box=SANDBOX_DIR): Promise<void> {
  const path = box + "/" + daemonFileName(box)
  const expected=buildDaemonScript(box)
  // Never execute a partial file left by an interrupted installation. A read
  // failure is not evidence that a locked script may be overwritten.
  if(await wsStat(wv,path)==='file' && await wsReadText(wv,path)===expected)return
  await wsWriteText(wv,path,expected)
  if(await wsReadText(wv,path)!==expected)throw Error('Daemon script verification failed')
}

export const ISSUE_TEXT = [
  " \x1b[1mMicroterm in Scripting\x1b[0m",
  " (c) 2026  Maxim Kupriianov",
  " \x1b[1m✨ Tip:\x1b[0m you can install any package using",
  " $ \x1b[3msudo apt-get install <package>\x1b[0m",
  "",
  "",
].join("\n")

/** Tiny #run boot script (no heredocs: heredocs hang/misparse in this guest shell). */
export function buildDaemonLoader(box=SANDBOX_DIR): string {
  const name = daemonFileName(box)
  return [
    "#!/bin/sh",
    "SBX=/workspace/"+box,
    // Run a copy from tmpfs so the workspace file on 9p is not held open forever.
    'cp "$SBX/' + name + '" /tmp/.sbx-daemon.sh 2>/dev/null || { echo "Microterm daemon copy failed" >&2; exit 1; }',
    'chmod +x /tmp/.sbx-daemon.sh 2>/dev/null || true',
    'nohup /bin/sh /tmp/.sbx-daemon.sh >/dev/null 2>&1 < /dev/null &',
    // Launch does not imply readiness. Only a fresh challenge response does.
    'if [ -s "$SBX/issue.txt" ]; then',
    '  sudo -n cp "$SBX/issue.txt" /etc/issue 2>/dev/null || cp "$SBX/issue.txt" /etc/issue 2>/dev/null || true',
    "  printf '\\033[2J\\033[H'",
    '  cat "$SBX/issue.txt"',
    "  fastfetch --config /etc/fastfetch/config.jsonc 2>/dev/null || true",
    "fi",
  ].join("\n")
}

export function shellQuote(s: string): string {
  return "'" + String(s || "").replace(/'/g, "'\"'\"'") + "'"
}

/** WebKit bug 325447 / 330158: iOS 27.0–27.2.x kills WebContent on cross-instance wasm tail calls. */
export function osNeedsTailCallWorkaround(): boolean {
  const parts = (Device.systemVersion || "").split(".").map((x) => parseInt(x, 10))
  const major = parts[0] || 0
  const minor = parts[1] || 0
  return major === 27 && minor < 3
}

type MountedWorkspace={slot:string;generation:string;io:Awaited<ReturnType<typeof nativeIO>>}
export interface SessionOptions {
  /** Internal host capability only; never constructed from a ScriptSession message. */
  workspace?: MountedWorkspace
  useWorkspaceSelection?: boolean
  port?: number
  ephemeral?: boolean
  packId?: string
  /** Explicit re-download on first start, regardless of which entry opens the session. */
  reinit?: boolean
  onProgress?: (text: string) => void
  localNetwork?: boolean
  ramMiB?: number
  disableSnapshots?: boolean
  guardedResume?: boolean
  /** Called from the injected page button to hide the presented UI. */
  onPageHide?: () => void
}

export interface StartOptions {
  /** Override the #run boot script (used by one-shot `run` mode). */
  bootScript?: string
  /** Install the guest command daemon at boot (service mode). */
  installDaemon?: boolean
  /** Load sandbox.html and render bootstrap progress before the VM page. */
  progressPage?: boolean
  onWebView?: (wv: WebViewController) => void
  fresh?: boolean
  reset?: boolean
  clearPack?: boolean
  reinit?: boolean
  /** Let the worker resume a compatible snapshot instead of forcing a cold boot. */
  allowResume?: boolean
  files?: Record<string, string>
  /** undefined = leave cookies alone */
  net?: boolean | null
}

export interface ExecOptions {
  budget?: ExecBudget
  timeoutMs?: number
  cwd?: string
  maxOutputChars?: number
}

export interface ExecResult extends CommandReceipt { ms: number; snapshotGuardUnavailable?: boolean; timeoutStage?:string }

export class DaemonUnavailable extends Error {
  constructor(message:string,readonly timedOut:boolean){super(message)}
}

export class MicrotermSession {
  readonly port: number
  readonly httpBase: string
  readonly ephemeral: boolean
  packId: string
  private readonly forcedPack?:string
  private box=SANDBOX_DIR
  readonly workaround: boolean
  private reinit: boolean
  fakeIP = false
  readonly localNetwork: boolean
  private readonly ramMiB?: number
  private skipSnapshots = false
  private localBridge: Awaited<ReturnType<typeof attachLocalNetwork>> | null = null
  readonly disableSnapshots: boolean
  readonly guardedResume: boolean
  private pendingView: WebViewController | null = null
  wv: WebViewController | null = null
  serverJob: NodeJob | null = null
  onProgress?: (text: string) => void
  booted = false
  lastEvalError = ""
  bootPhase = 'page'
  bootElapsedMs = 0
  bootTimeout(){return t('errVmBootTimeout')+' · '+this.bootPhase+' · '+Math.round(this.bootElapsedMs/1000)+'s'}
  lastUrl = ""
  private startPromise: Promise<void> | null = null
  private readyPromise: Promise<void> | null = null
  private verifiedAt=0
  private probe={state:'idle',stage:'idle',elapsedMs:0,claimedMs:-1,attempt:0}
  daemonStatus(){
    const age=Date.now()-this.verifiedAt
    const fresh=this.booted&&this.verifiedAt>0&&age>=0&&age<30000
    return {...this.probe,state:this.probe.state==='ready'&&!fresh?'stale':this.probe.state}
  }
  private startedWithDaemon = false
  private clockTimer: any = null
  private seq = 0
  private stopped = false
  onForwardChange?: () => void
  private onPageHide?: () => void

  private workspace?:MountedWorkspace
  private nativeFiles?:ReturnType<typeof workspaceFiles>
  private readonly selected?:{generation:string;revision:number;native:boolean;backend:'app'|'icloud'|'opfs';epoch?:number}
  get nativeWorkspace(){return !!this.workspace||!!this.selected?.native}
  constructor(opts: SessionOptions = {}) {
    if(opts.useWorkspaceSelection){
      requireSetup()
      if(opts.workspace)throw Error('Workspace identity')
      const generation=current(),v=workspaceLocation(DATA_ROOT,generation).state()
      this.selected={generation,revision:v.revision,native:v.active.kind!=='opfs',backend:v.active.kind,epoch:v.active.kind==='icloud'?v.active.epoch:undefined}
    }
    if(opts.workspace){
      const ws=opts.workspace
      if(!/^mtws-[a-f0-9]{32}-[0-9]{1,10}$/.test(ws.slot)||opts.ephemeral||ws.generation!==current())throw Error('Workspace identity')
      this.workspace=ws
      this.nativeFiles=workspaceFiles(ws.io,()=>!this.stopped&&ws.generation===current())
    }
    this.port = Number(opts.port || DEFAULT_PORT)
    this.httpBase = "http://127.0.0.1:" + this.port
    this.ephemeral = Boolean(opts.ephemeral)
    this.forcedPack=opts.packId
    this.packId = opts.packId||DEFAULT_PACK
    this.workaround = osNeedsTailCallWorkaround()
    this.reinit = opts.reinit === true
    this.localNetwork = opts.localNetwork !== false
    this.ramMiB = opts.ramMiB
    this.disableSnapshots=this.nativeWorkspace||opts.disableSnapshots===true
    this.guardedResume = opts.guardedResume === true&&!this.disableSnapshots
    this.onProgress = opts.onProgress
    this.onPageHide = opts.onPageHide
  }

  private ensureSandboxPage(): void {
    if (FileManager.existsSync(SITE_ROOT + "/sandbox.html")) return
    FileManager.createDirectorySync(SITE_ROOT, true)
    FileManager.writeAsStringSync(SITE_ROOT + "/sandbox.html", SANDBOX_HTML)
  }

  private generation=''
  private async ensureServer(): Promise<void> {
    if (this.serverJob) return
    this.serverKey=Array.from(crypto.getRandomValues(new Uint8Array(24)),v=>v.toString(16).padStart(2,'0')).join('')
    const budget=Math.floor((this.deviceMiB-1536)*1048576)
    if(this.selected){
      const store=workspaceLocation(DATA_ROOT,this.generation)
      if(this.generation!==this.selected.generation||this.selected.revision!==store.state().revision)throw Error('Workspace changed; reopen Microterm')
      if(this.selected.native&&!this.workspace){
        if(this.ephemeral||this.port!==DEFAULT_PORT)throw Error('Native workspace requires a persistent session on the default port')
        const ws=await store.open();if(!ws)throw Error('Workspace unavailable')
        this.workspace=ws;this.nativeFiles=workspaceFiles(ws.io,()=>!this.stopped&&ws.generation===current())
      }
    }
    if(this.workspace){
      if(this.generation!==this.workspace.generation)throw Error('Workspace generation changed')
      await this.workspace.io.call({op:'stat',path:''})
    }
    this.serverJob = await Node.start("server.mjs", { args: [String(this.port), SITE_ROOT,String(this.nativeGiB),this.serverKey,String(budget),String(this.selectedRam),this.packId,String(DEFAULT_PORT),this.generation,this.workspace?.slot||'',String(this.selected?.revision??0)] })
    let ready = false
    for (let i = 0; i < 80 && !ready; i++) {
      try { ready = (await (await fetch(this.httpBase + "/__ping")).text())===this.serverKey.slice(0,12) } catch (_) {}
      if (!ready) await sleep(100)
    }
    if (!ready || this.stopped) throw new Error(t('runtimeBusy'))
    this.ownsServer=true
    assertActive(this.generation)
    // A maintenance session could have completed while we were waiting for the port.
    if(this.selected&&workspaceLocation(DATA_ROOT,this.generation).state().revision!==this.selected.revision)throw Error('Workspace changed; reopen Microterm')
    if(this.workspace)await this.workspace.io.call({op:'stat',path:''})
  }

  private ownsServer=false
  private maintaining=false
  private issue: {stage:string, code:string, message:string} | null = null
  private async control(action:'check'|'enable',root=SITE_ROOT,full=false){
    if(!this.ownsServer||this.stopped||!root.startsWith(SITE_ROOT))throw Error(t('runtimeBusy'))
    const headers:Record<string,string>={'X-Mt-Key':this.serverKey,'X-Mt-Full':full?'1':'0'}
    if(root!==SITE_ROOT)headers['X-Mt-Stage']=root.slice(SITE_ROOT.length)
    const r=await fetch(this.httpBase+'/__'+action,{method:'POST',headers})
    if(this.stopped||!this.ownsServer)throw Error(t('runtimeBusy'))
    if(r.status===409&&action==='check')throw new MirrorError('runtime')
    if(r.status!==200||await r.text()!=='ok')throw Error(t('errLocalServer'))
  }

  private async prepareSite(force:boolean,manual:boolean){
    this.onProgress?.(t('runtimeCheck'))
    recoverBootstrap(SITE_ROOT)
    const state=force?'replace':inspectMirror(SITE_ROOT)
    const verify=async (stage:string)=>{
      this.onProgress?.(t('runtimeVerify'))
      await this.control('check',stage,true)
      if(this.stopped)throw Error(t('runtimeBusy'))
    }
    if(state==='migrate'){
      this.onProgress?.(t('runtimeMigrate'))
      await upgradeDiskMirror(SITE_ROOT,verify)
    }else if(state==='replace'||state==='empty'){
      const localPack=FileManager.existsSync(SITE_ROOT+'/packs/'+DEBIAN+'/manifest.json')
      await runBootstrap({siteRoot:SITE_ROOT,packId:this.packId,localPack,verify,onProgress:m=>this.onProgress?.(m)})
      this.reinit=false
    }
    this.onProgress?.(t('runtimeVerify'))
    await this.control('check',SITE_ROOT,manual&&state==='ready')
    archivePrevious(SITE_ROOT)
    return state
  }

  // No WebView, volume, OPFS access or guest startup during maintenance.
  async maintain(confirm:(reason:string)=>Promise<boolean>):Promise<string>{
    if(this.stopped||this.startPromise||this.maintaining||this.serverJob||this.wv)throw Error(t('runtimeBusy'))
    this.maintaining=true
    try{
      this.generation=current()
      this.deviceMiB=await freeMiB()
      await this.ensureServer()
      recoverBootstrap(SITE_ROOT)
      let reason=''
      try{
        const state=inspectMirror(SITE_ROOT)
        if(state==='ready'){
          await this.prepareSite(false,true)
          this.issue=null
          return t('runtimeGood')
        }
        if(state==='migrate'){
          if(!await confirm(t('runtimeMigrate')))return t('cancelled')
          await this.prepareSite(false,true)
          this.issue=null
          return t('runtimeDone')
        }
        reason=t('runtimeEmpty')
      }catch(e){if(!(e instanceof MirrorError))throw e;reason=e.message}
      if(!await confirm(reason))return t('cancelled')
      if(this.deviceMiB>=0&&this.deviceMiB<512)throw Error(t('runtimeSpace'))
      await this.prepareSite(true,true)
      this.issue=null
      return t('runtimeDone')
    }finally{await this.releaseResources();this.maintaining=false}
  }

  async offline<T>(fn:()=>Promise<T>){
    if(this.port!==DEFAULT_PORT||this.stopped||this.startPromise||this.maintaining||this.serverJob||this.wv)throw Error(t('backupBusy'))
    this.maintaining=true
    try{return await fn()}finally{this.maintaining=false}
  }

  get repairing(){return this.maintaining}

  private createWebView(): WebViewController {
    // "none" lets the silent keep-alive audio element start without a user gesture
    // (the page usually lives in an offscreen window where no tap can happen).
    const wv = new WebViewController({
      ephemeral: this.ephemeral,
      mediaTypesRequiringUserActionForPlayback: "none",
      settings: { inactiveSchedulingPolicy: "none" },
    })
    return wv
  }

  async updatePageProgress(text: string): Promise<void> {
    if (!this.wv) return
    try {
      await this.wv.evaluateJavaScript(
        "(()=>{const el=document.getElementById('st'); if(el){el.style.whiteSpace='pre-wrap'; el.textContent=" + JSON.stringify(text) + "} return 1})()"
      )
    } catch (_) {}
  }

  private nativeGiB = 0
  private selectedRam = 0
  private serverKey = ''
  private largeRam = false
  private deviceMiB=-1
  private diskInfo:any=null
  private vmQuery(): string {
    const params = ['mt_free='+this.deviceMiB,this.workaround ? 'mt_td=1' : '', this.localNetwork ? 'mt_nat=1' : '', this.largeRam ? 'mt_ram=2560' : '', this.skipSnapshots ? 'mt_nosnap=1' : ''].filter(Boolean)
    return params.length ? '?' + params.join('&') : ''
  }

  private buildVmUrl(bootScript?: string): string {
    const q = this.vmQuery()
    const script = bootScript && bootScript.length > 0 ? bootScript : buildDaemonLoader(this.box)
    return this.httpBase + "/" + q + "#run=base64;" + textToB64(script)
  }

  start(opts: StartOptions = {}): Promise<void> {
    if(this.selected){try{requireSetup();assertActive(this.selected.generation)}catch(e){return Promise.reject(e)}}
    if(this.maintaining)return Promise.reject(Error(t('runtimeBusy')))
    if (this.startPromise) return this.startPromise
    this.issue=null
    if (this.stopped) return Promise.reject(Error('Session stopped'))
    const p = this.doStart(this.guardedResume ? { ...opts, installDaemon: true, progressPage: false, allowResume: true } : opts)
    this.startPromise = p.catch(async (e) => {
      await this.releaseResources()
      this.startPromise=null
      this.readyPromise=null
      throw e
    })
    return this.startPromise
  }

  private releasePending(): void {
    const wv = this.pendingView
    this.pendingView = null
    if (wv) { this.localBridge?.shutdown(); this.localBridge = null }
    try { wv?.dispose() } catch (_) {}
  }

  private async configureView(wv: WebViewController) {
    await wv.addScriptMessageHandler('mtSelectOS',async (msg:any,info)=>{
      const frame=info?.frame,so=frame?.securityOrigin
      if(!frame?.isMainFrame||so?.protocol!=='http'||so.host!=='127.0.0.1'||Number(so.port)!==this.port||frame.url?.split(/[?#]/)[0]!==this.httpBase+'/'||this.wv!==wv||this.stopped||!['alpine','debian'].includes(msg))return ''
      try {return await choosePack(SITE_ROOT,msg==='alpine'?ALPINE:DEBIAN,m=>{this.onProgress?.(m);void wv.callAsyncJavaScript("const p=document.getElementById('mtPackProgress');if(p)p.textContent=msg",{msg:m}).catch(()=>{})})?t('distroSaved'):''}catch(e){return String(e)}
    },{includeFrameInfo:true})
    await wv.addUserScript({source:`window.__mtSelectOS=async os=>{if(window.__mtPicking)return;window.__mtPicking=true;const p=document.createElement('div');p.id='mtPackProgress';p.style.cssText='position:fixed;top:15%;left:5%;max-width:90%;z-index:2147483647;background:#161922;color:white;padding:12px;border-radius:10px;overflow-wrap:anywhere';p.textContent='Linux · '+os;document.body.append(p);try{const r=await window.webkit.messageHandlers.mtSelectOS.postMessage(os);if(r)alert(r)}catch(e){alert(String(e))}finally{p.remove();window.__mtPicking=false}}`,injectionTime:'documentStart',forMainFrameOnly:true})
    if(this.workspace)await mountWorkspace(wv,this.httpBase,this.workspace.io,()=>!this.stopped&&this.wv===wv&&this.generation===current())
    if(this.nativeGiB)await wv.addUserScript({source:`if(location.origin===${JSON.stringify(this.httpBase)}&&location.pathname==='/')window.__mtNativeKey=${JSON.stringify(this.serverKey)}`,injectionTime:'documentStart',forMainFrameOnly:true})
    if (this.localNetwork) {
      const bridge = await attachLocalNetwork(wv, this.httpBase, this.fakeIP,()=>this.onForwardChange?.())
      if (this.stopped) { bridge.shutdown(); throw Error('Session stopped') }
      this.localBridge?.shutdown()
      this.localBridge = bridge
    }
    try {
      await wv.addScriptMessageHandler('mtHide', () => {
        if (this.wv === wv) { try { this.onPageHide?.() } catch (_) {} }
        return 'ok'
      })
    } catch (_) {}
    for (const source of [WEBUI_SCRIPT, WEBUI_AUDIO_SCRIPT]) {
      try { await wv.addUserScript({source, injectionTime: 'documentEnd', forMainFrameOnly: true}) } catch (_) {}
    }
    try { await wv.setSettings({inactiveSchedulingPolicy: 'none'}) } catch (_) {}
  }

  private bootMode: 'cold' | 'restored' | null = null
  private async guardedLoad(url: string) {
    const marker = JSON.parse(FileManager.readAsStringSync(BOOTSTRAP_MARKER))
    if (!marker.patches?.includes(RECOVERY_PATCH)) throw Error('Snapshot guard is not installed on this mirror')
    const target = url.replace(/^(.*?)(#|$)/, (_, base: string, hash: string) => base + (base.includes('?') ? '&' : '?') + 'mt_rg=1' + hash)
    const stopped = () => this.stopped
    const result = await recoverOnce(async expected => {
      if (!this.pendingView) {
        this.pendingView = this.createWebView()
        await this.configureView(this.pendingView)
      }
      const view = this.pendingView
      if (!view || this.stopped) throw Error('Session stopped')
      await view.addUserScript({source: recoveryBridge(expected), injectionTime:'documentStart', forMainFrameOnly:true})
      if (this.stopped || !await view.loadURL(target)) throw Error(t('errPageLoad'))
      return await waitForRestore(view, stopped)
    }, async () => { this.releasePending() }, stopped)
    if (this.stopped || !this.pendingView) throw Error('Session stopped')
    this.bootMode = result === 'output' ? 'restored' : 'cold'
    this.wv = this.pendingView
    this.pendingView = null
    this.lastUrl = target
  }

  private async doStart(opts: StartOptions): Promise<void> {
    let step = "init"
    if (this.guardedResume && (this.ephemeral || opts.reset || opts.fresh || opts.clearPack || opts.files || opts.bootScript)) throw Error('Incompatible snapshot guard options')
    try {
    this.deviceMiB=await freeMiB()
    if(this.deviceMiB>=0&&this.deviceMiB<512)throw Error('Insufficient device storage / 设备可用空间不足')
    const reinit=this.reinit||opts.reinit===true
    if(opts.reset)throw Error('Shared workspace reset is disabled')
    this.box=SANDBOX_DIR
    this.generation=current()
    if(this.generation&&this.port!==DEFAULT_PORT)throw Error(t('backupState'))
    const profile = directory(DATA_ROOT,this.generation) + '/device.json'
    this.fakeIP = this.localNetwork && fakeIPEnabled()
    this.packId=this.forcedPack||selectedPack()
    if(this.packId!==ALPINE&&this.packId!==DEBIAN)throw Error(t('distroInvalid'))
    if(this.packId===ALPINE)this.box=SANDBOX_DIR+'-alpine'
    const prefs=resources()
    this.nativeGiB=prefs.nativeGiB
    this.selectedRam=this.ramMiB??prefs.ramMiB
    if(!this.selectedRam&&FileManager.existsSync(profile)&&JSON.parse(FileManager.readAsStringSync(profile)).ramMiB===2560)this.selectedRam=2560
    if(![0,320,384,512,1024,1536,2048,2560,3072].includes(this.selectedRam))throw Error('Invalid RAM setting')
    if(this.nativeGiB && (this.deviceMiB<2048||this.port!==DEFAULT_PORT||opts.reset||opts.fresh||opts.clearPack||this.ephemeral))throw Error('Native disk requires 2 GiB free, fixed port and a persistent session')
    this.largeRam = this.selectedRam===2560
    this.skipSnapshots = !!opts.bootScript || this.ephemeral || this.disableSnapshots
    step='ensureServer'
    await this.ensureServer()
    step='runtime'
    await this.prepareSite(reinit,false)
    this.ensureSandboxPage()
    await this.control('enable')
    this.onProgress?.(t('vmStarting'))
    step = "createWebView"
    const wv = this.createWebView()
    if (this.guardedResume) this.pendingView = wv
    else this.wv = wv
    step = "webui"
    await this.configureView(wv)

    // Network selection is per page. Never alter the shared 127.0.0.1 cookies.

    if(this.packId===ALPINE){
      step='Alpine'
      await ensureAlpine(SITE_ROOT,m=>this.onProgress?.(m))
    }
    // Keep caller boot policy. The patched worker independently checks snapshot identity.
    const prepNeeded = Boolean(this.workspace || this.generation || opts.fresh || opts.clearPack || (opts.files && Object.keys(opts.files).length > 0))
    if (prepNeeded) {
      step = "prep"
      if (!await wv.loadURL(this.httpBase + "/sandbox.html"))throw Error(t("errPageLoad"))
      await checkGeneration(wv,DATA_ROOT,this.generation)
      if (!this.skipSnapshots && opts.fresh===true) await deleteSnapshots(wv,this.packId,this.nativeGiB>0,this.selected?.revision??0)
      if (opts.clearPack) await clearPackCache(wv,this.packId)
      if(this.workspace){
        const ok=await wv.callAsyncJavaScript(`const top=await navigator.storage.getDirectory();const root=generation?await top.getDirectoryHandle(generation):top;const dir=await root.getDirectoryHandle(slot);for(const key of ['metadata.json','symlinks.json']){const f=await (await dir.getFileHandle(key)).getFile();const v=JSON.parse(await f.text());if(!v||typeof v!=='object'||Array.isArray(v))return false}return true`,{generation:this.generation,slot:this.workspace.slot})
        if(!ok)throw Error('Workspace metadata missing')
      }
      if(opts.files&&this.nativeFiles){for(const [path,text] of Object.entries(opts.files))await this.nativeFiles.write(path,String(text))}
      else if (opts.files) await wsWriteMany(wv, opts.files)
    }

    const bootScript = opts.bootScript && opts.bootScript.length > 0
      ? opts.bootScript
      : (opts.installDaemon ? buildDaemonLoader(this.box) : "")
    this.startedWithDaemon = Boolean(opts.installDaemon && !opts.bootScript)
    if (opts.installDaemon && !opts.bootScript) {
      step = "writeDaemon"
      // Write the daemon script into the guest workspace from the host side
      // (guest heredocs are unreliable on this 9p mount).
      if (!prepNeeded) {
        if(!await wv.loadURL(this.httpBase + "/sandbox.html"))throw Error(t("errPageLoad"))
      }
      await ensureDaemonScript(wv,this.box)
      // Best effort: a guest that still holds one of these open makes OPFS refuse
      // the rewrite; the boot does not depend on them being refreshed right now.
      try { await wsWriteText(wv, this.box + "/issue.txt", ISSUE_TEXT) } catch (_) {}
      try { await wsWriteText(wv, this.box + "/hosttime", buildHostTimeText()) } catch (_) {}
    }
    const url = bootScript.length > 0
      ? this.httpBase + "/" + this.vmQuery() + "#run=base64;" + textToB64(bootScript)
      : this.httpBase + "/" + this.vmQuery()
    step = "loadURL"
    if (this.guardedResume) {
      await this.guardedLoad(url)
      if (this.wv) opts.onWebView?.(this.wv)
      this.startClockTimer()
      return
    }
    const okLoad = await wv.loadURL(url)
    this.lastUrl = url
    if (!okLoad) throw new Error(t("errPageLoad"))
    if (opts.onWebView) opts.onWebView(wv)
    this.startClockTimer()
    } catch (e) {
      this.issue={stage:step,code:e instanceof MirrorError?e.code:'failed',message:e instanceof Error?e.message:String(e)}
      if(e instanceof MirrorError)throw e
      throw new Error('['+step+'] '+this.issue.message)
    }
  }

  /** Push the device time/timezone to the guest (daemon applies it to the clock + /etc/localtime). */
  private async writeHostTime(): Promise<void> {
    const wv = this.wv
    if (!wv) return
    try { await wsWriteText(wv, this.box + "/hosttime", buildHostTimeText()) } catch (_) {}
  }

  private startClockTimer(): void {
    if (this.clockTimer != null) return
    this.clockTimer = setInterval(() => {
      if (this.stopped || !this.wv) return
      void this.writeHostTime()
    }, 15000)
  }

  private stopClockTimer(): void {
    if (this.clockTimer != null) {
      try { clearInterval(this.clockTimer) } catch (_) {}
      this.clockTimer = null
    }
  }

  async waitBooted(timeoutMs: number, allowTransfer = false): Promise<boolean> {
    if (!this.wv) return false
    if (this.booted) return true
    const started = Date.now()
    let diskSince=0, highWater=0, deadline=started+timeoutMs
    const limit=deadline+(allowTransfer?420000:0)
    const probe=async (p:Promise<any>)=>{
      let timer:ReturnType<typeof setTimeout>|undefined
      try{return await Promise.race([p,new Promise<never>((_,reject)=>{
        timer=setTimeout(()=>reject(Error('Boot probe timeout')),Math.max(1,deadline-Date.now()))
      })])}finally{if(timer!==undefined)clearTimeout(timer)}
    }
    while (Date.now()<deadline) {
      if(this.stopped||!this.wv)return false
      this.bootElapsedMs=Date.now()-started
      try {
        const raw = String(await probe(this.wv.evaluateJavaScript(
          "return JSON.stringify({diskError:!!window.__mtDiskError,phase:window.__mtPhase,bytes:window.__mtPackBytes,failed:!!document.querySelector('.terminal-loading-error'),hasOverlay: !!document.querySelector('.terminal-loading-overlay'), title: document.title, ready: document.readyState})"
        )))
        this.lastEvalError = ""
        let st: any = null
        try { st = JSON.parse(raw) } catch (_) {}
        if(st?.diskError){this.bootPhase='disk';throw Error('Disk error: '+t('bootFailed'))}
        if(st?.failed){this.bootPhase='error';throw Error(t('bootFailed'))}
        if(st?.hasOverlay){
          diskSince=0
          this.bootPhase=['pack','manifest','loading-wasm','mounting','spawning','booting','running','ctl-ready'].includes(st.phase)?st.phase:'loading'
          if(allowTransfer&&st.phase==='pack'&&Number.isSafeInteger(st.bytes)&&st.bytes>highWater&&Date.now()<deadline){
            highWater=st.bytes;deadline=Math.min(limit,Date.now()+timeoutMs)
          }
        }
        // The VM page is only really up once its document finished loading, it is not the
        // bridge/progress page, and the terminal loading overlay is gone.
        if (st && st.ready === "complete" && !st.hasOverlay && typeof st.title === "string" && st.title.length > 0 && st.title !== "Microterm Sandbox Bridge") {
          if(!diskSince)diskSince=Date.now()
          this.bootPhase='disk'
          const disk=JSON.parse(String(await probe(this.wv.callAsyncJavaScript('return JSON.stringify({info:window.__mtDiskState?.()||null,error:window.__mtDiskError||null})'))))
          this.diskInfo=disk.info
          if(disk.error)throw Error('Disk error: '+disk.error)
          if(!disk.info&&Date.now()-diskSince>45000)throw Error(t('errPageLoad'))
          if(!disk.info?.verified){if(Date.now()-diskSince>45000)throw Error('Disk error: ext4 size not verified / 数据盘扩容未确认');await sleep(400);continue}
          if(this.stopped||Date.now()>=deadline)return false
          this.bootPhase='ready'
          this.booted = true
          return true
        }
      } catch (e) {
        if(String(e).includes(t('bootFailed'))||String(e).includes('Disk error:')||String(e).includes(t('errPageLoad')))throw e
        this.lastEvalError = String(e)
        if(this.lastEvalError.includes('Boot probe timeout')){this.bootPhase='unresponsive';break}
      }
      await sleep(Math.max(0,Math.min(900,deadline-Date.now())))
    }
    this.bootElapsedMs=Date.now()-started
    return false
  }

  // Enter on the page event loop before writing to the 9p inbox. If a save
  // already owns the VM, wait for its ack before publishing a new command.
  private async commandWindow<T>(wv:WebViewController, task:()=>Promise<T>,budget?:ExecBudget):Promise<T>{
    budget?.check('snapshot')
    const ok=await wv.callAsyncJavaScript(`
      const stop=Math.min(Date.now()+15000,${budget?.until||Number.MAX_SAFE_INTEGER});
      while(window.__mtSnapBusy?.()){
        if(Date.now()>stop)return false;
        await new Promise(r=>setTimeout(r,100));
      }
      window.__mtCmdCount=(window.__mtCmdCount||0)+1;return true`)
    if(!ok){budget?.check('snapshot');throw Error('Snapshot busy; no command submitted')}
    try{return await task()}
    finally{
      try{await wv.callAsyncJavaScript(`window.__mtCmdUntil=performance.now()+1500;window.__mtCmdCount=Math.max(0,(window.__mtCmdCount||0)-1);return true`)}catch{}
    }
  }

  private async ensureDaemon():Promise<void>{
    const wv=this.wv
    if(!wv||!this.booted||this.stopped)throw Error(t('errNoWebView'))
    const start=Date.now(),until=start+135000
    const probe=this.probe={state:'checking',stage:'snapshot',elapsedMs:0,claimedMs:-1,attempt:this.probe.attempt+1}
    const id='ping'+start+'_'+(++this.seq)+'_'+(Math.random().toString(36).slice(2,10)||'0')
    const inbox=this.box+'/inbox/'+id+'.cmd'
    let expired=false,timer:ReturnType<typeof setTimeout>|undefined
    const valid=()=>!expired&&!this.stopped&&this.wv===wv&&Date.now()>=start&&Date.now()<until
    try{
      // Bound the readiness promise even if a bridge call stops returning.
      // The window still owns its lease until it finishes or the view closes.
      const task=this.commandWindow(wv,async()=>{
        if(!valid())throw Error('Stopped')
        probe.stage='publish'
        let needsGuard=true
        try{
          // A plain printf works on daemons restored from pre-4.2.3 snapshots.
          // No guest action other than this harmless probe is submitted here.
          const sent=await sandboxCall(wv,'publishCommand',{relPath:inbox,b64:textToB64("printf '%s' 'mt1:"+id+"'\n"),deadlineAt:until})
          if(sent!=='published'){needsGuard=sent!=='expired';throw Error('Probe not published')}
          probe.stage='inbox'
          while(valid()){
            const state=await sandboxCall(wv,'probeReceipt',{relPath:this.box,b64:id})
            probe.elapsedMs=Date.now()-start
            if(!valid())break
            if(state==='ack'){
              needsGuard=false
              probe.stage='ack'
              try{await sandboxCall(wv,'forgetProbe',{relPath:this.box,b64:id})}catch{}
              return
            }
            if(state==='invalid'){probe.stage='invalid';throw Error('Invalid probe reply')}
            if(state==='claimed'||state==='receipt'){
              if(probe.claimedMs<0)probe.claimedMs=probe.elapsedMs
              probe.stage=state
            }else if(state==='bridge')probe.stage='bridge'
            else if(probe.claimedMs<0)probe.stage='inbox'
            await sleep(Math.max(1,Math.min(300,until-Date.now())))
          }
          throw Error('Probe expired')
        }finally{
          if(needsGuard&&this.wv===wv&&!this.stopped){
            // Withdraw only our probe, never an application command. A claimed
            // probe can still finish after the request; protect its open files.
            try{await wsDelete(wv,inbox)}catch{}
            try{await sandboxCall(wv,'watchLate',{relPath:this.box,b64:id})}catch{probe.stage='guard'}
          }
        }
      })
      await Promise.race([task,new Promise<never>((_,reject)=>{
        timer=setTimeout(()=>{expired=true;reject(Error('Probe expired'))},Math.max(0,until-Date.now()))
      })])
      if(!valid())throw Error('Stopped')
      this.verifiedAt=Date.now();probe.state='ready'
    }catch{
      this.verifiedAt=0;probe.state='failed'
      throw new DaemonUnavailable(t('errDaemonNoResponse')+' · '+probe.stage,Date.now()>=until)
    }finally{if(timer!==undefined)clearTimeout(timer);probe.elapsedMs=Math.max(0,Date.now()-start)}
  }

  ensureReady():Promise<void>{
    if(this.readyPromise)return this.readyPromise
    if(!this.stopped&&this.daemonStatus().state==='ready')return Promise.resolve()
    const p=(async()=>{
      if(!this.startPromise)await this.start({installDaemon:true})
      else await this.startPromise
      if(!this.booted&&!await this.waitBooted(180000,true))throw Error(this.bootTimeout())
      await this.ensureDaemon()
    })()
    const shared=p.finally(()=>{if(this.readyPromise===shared)this.readyPromise=null})
    this.readyPromise=shared
    return shared
  }

  /** Ensure the VM page exists (no daemon / boot wait needed for OPFS file bridging). */
  private async ensurePage(): Promise<WebViewController> {
    if (!this.startPromise) await this.start({ installDaemon: true })
    else await this.startPromise
    if (!this.wv) throw new Error(t("errNoWebView"))
    return this.wv
  }

  async exec(cmd: string, opts: ExecOptions = {}): Promise<ExecResult> {
    const t0 = Date.now()
    const budget=opts.budget
    if(budget){budget.check('ready');await budget.ready('ready',this.ensureReady())}
    else await this.ensureReady()
    const wv = this.wv as WebViewController
    return this.commandWindow(wv,async()=>{
      budget?.check('snapshot');budget?.mark('snapshot')
      const result=await this.doExec(wv,t0,cmd,opts)
      if(result.state==='completed'&&!this.stopped)this.verifiedAt=Date.now()
      if(result.timedOut||result.resultError==='submit_unknown'||result.resultError==='exit_unavailable'){
        this.verifiedAt=0
        try{await sandboxCall(wv,'watchLate',{relPath:this.box,b64:result.commandId})}
        catch{result.snapshotGuardUnavailable=true}
      }
      return result
    },budget)
  }
  private async doExec(wv:WebViewController,t0:number,cmd:string,opts:ExecOptions):Promise<ExecResult>{
    const id = "c" + (++this.seq) + "_" + Date.now()
    const cwd = opts.cwd ? String(opts.cwd) : "/workspace"
    if(cwd.includes('\0')||cwd.startsWith('-'))throw Error('Invalid working directory')
    const script = "CDPATH='' cd " + shellQuote(cwd) + " || exit 125\n" + String(cmd || "") + "\n"
    await this.writeHostTime()
    const timeoutMs = Math.max(1000, Number(opts.timeoutMs ?? 60000))
    if(!Number.isFinite(timeoutMs))throw Error('Invalid command deadline')
    const budget=opts.budget
    budget?.check('hostTime');budget?.mark('hostTime')
    if(this.workspace){
      assertActive(this.generation)
      await this.workspace.io.call({op:'stat',path:'',until:budget?.until})
      assertActive(this.generation)
      if(this.stopped||this.wv!==wv)throw new BeforeSubmission('publish')
      budget?.check('publish')
    }
    const relPath=this.box+'/inbox/'+id+'.cmd'
    let published:string
    try{published=await sandboxCall(wv,'publishCommand',{relPath,b64:textToB64(script),deadlineAt:budget?.until})}
    catch{published='uncertain'}
    if(published==='expired')throw new BeforeSubmission('publish')
    budget?.mark('publish')
    if(published!=='published')return {...unknown(id,false,'submit_unknown'),ms:Date.now()-t0}
    const guestDeadline=Date.now()+timeoutMs
    const deadline=Math.min(guestDeadline,budget?.until||guestDeadline)
    let done = false
    while (Date.now() < deadline) {
      await sleep(Math.max(1,Math.min(200,deadline-Date.now())))
      try {
        if ((await wsStat(wv, this.box + "/out/" + id + ".rc")) === "file") { done = true; break }
      } catch (_) {}
    }
    budget?.mark('resultWait')
    if (!done) {
      try { await wsDelete(wv, this.box + "/inbox/" + id + ".cmd") } catch (_) {}
      return { ...unknown(id,true), timeoutStage:deadline<guestDeadline?'rpc_budget':'command', ms: Date.now() - t0 }
    }
    const result=await readReceipt(wv,this.box,id,opts.maxOutputChars,true,deadline)
    if(result.state!=='completed')return {...result,ms:Date.now()-t0}
    try { await wsDelete(wv, this.box + "/out/" + id + ".out") } catch (_) {}
    try { await wsDelete(wv, this.box + "/out/" + id + ".rc") } catch (_) {}
    try { await wsDelete(wv, this.box + "/work/" + id + ".sh") } catch (_) {}
    return { ...result, ms: Date.now() - t0 }
  }

  forward(guestPort:unknown,localPort?:unknown){
    if(!this.booted||this.stopped||!this.localNetwork||!this.localBridge||!this.wv)throw Error(t('forwardNeedVM'))
    return this.localBridge.forwarding.start(guestPort,localPort)
  }
  unforward(){return this.localBridge?.forwarding.stop()??false}
  get forwarding(){return this.localBridge?.forwarding.status()??null}

  async commandResult(id:string,maxChars?:number):Promise<ExecResult>{
    checkId(id)
    const start=Date.now(),wv=this.wv
    if(!wv||!this.booted)return {...unknown(id,false,'bridge_unavailable'),ms:Date.now()-start}
    const result=await readReceipt(wv,this.box,id,maxChars)
    return {...result,ms:Date.now()-start}
  }

  async writeFile(relPath: string, data: string, encoding: "text" | "base64" = "text"): Promise<number> {
    const wv = await this.ensurePage()
    if(this.nativeFiles)return this.nativeFiles.write(relPath,data,encoding)
    const b64 = encoding === "base64" ? String(data || "") : textToB64(String(data || ""))
    await sandboxCall(wv, "write", { relPath, b64 })
    return b64.length
  }

  async readFile(relPath: string, opts: { encoding?: "text" | "base64"; maxChars?: number } = {}): Promise<{ data: string; truncated: boolean }> {
    const wv = await this.ensurePage()
    if(this.nativeFiles)return this.nativeFiles.read(relPath,opts)
    const b64 = await wsReadB64(wv, relPath)
    let data = opts.encoding === "base64" ? b64 : b64ToText(b64)
    const maxChars = Number(opts.maxChars || 20000)
    let truncated = false
    if (data.length > maxChars) {
      data = data.slice(0, maxChars)
      truncated = true
    }
    return { data, truncated }
  }

  async list(indexPath = "", depthLimit = 2): Promise<{ path: string; dir: boolean; size?: number; mtime?: number }[]> {
    const wv = await this.ensurePage()
    if(this.nativeFiles)return this.nativeFiles.list(indexPath,depthLimit)
    const entries = await wsList(wv, depthLimit)
    const prefix = String(indexPath || "").replace(/^\/+|\/+$/g, "")
    if (!prefix) return entries
    return entries.filter((e) => e.path === prefix || e.path.startsWith(prefix + "/"))
  }

  async remove(relPath: string): Promise<string> {
    const wv = await this.ensurePage()
    if(this.nativeFiles)return this.nativeFiles.remove(relPath)
    return await wsDelete(wv, relPath)
  }

  status(): Record<string, any> {
    return {
      port: this.port,
      booted: this.booted,
      bootPhase:this.bootPhase,bootElapsedMs:this.bootElapsedMs,
      packId:this.packId,
      started: Boolean(this.startPromise),
      diagnostic:this.issue,
      maintaining:this.maintaining,
      daemon: this.startedWithDaemon,
      daemonProbe:this.daemonStatus(),
      workaround: this.workaround,
      localNetwork: this.localNetwork,
      fakeIP: this.localNetwork && this.fakeIP,
      requestedRamMiB: this.selectedRam || null,
      guardedResume: this.guardedResume,
      workspace:{backend:this.selected?.backend??(this.workspace?'native':'opfs'),revision:this.selected?.revision??0,epoch:this.selected?.epoch,mirror:!this.nativeWorkspace,coldOnly:this.disableSnapshots},
      bootMode: this.bootMode,
      disk: this.diskInfo,
      forwarding:this.forwarding,
      networkStats: this.localBridge ? {...this.localBridge.stats} : null,
      os: Device.systemVersion,
    }
  }

  async shutdown(): Promise<void> {
    if (this.stopped) return
    this.stopped = true
    await this.releaseResources()
  }

  diskCloseState='not-mounted'
  private cleaning: Promise<void> | null=null
  private releaseResources():Promise<void>{
    if(!this.cleaning)this.cleaning=this.cleanup().finally(()=>{this.cleaning=null})
    return this.cleaning
  }
  private async cleanup(){
    this.workspace?.io.close()
    if(this.selected){this.workspace=undefined;this.nativeFiles=undefined}
    this.releasePending()
    this.stopClockTimer()
    // dispose() alone may leave a live page writing snapshots after shutdown.
    // Navigate away while the local server still exists so pagehide stops workers.
    this.localBridge?.shutdown()
    this.localBridge = null
    if (this.wv && this.serverJob) {
      try {
        this.diskCloseState=String(await Promise.race([
          this.wv.callAsyncJavaScript(`return window.__mtFinishDisk?await window.__mtFinishDisk():'not-mounted'`),
          sleep(9000).then(()=>'unknown')]))
      }catch{this.diskCloseState='unknown'}
      try { await Promise.race([this.wv.loadURL(this.httpBase + '/sandbox.html'), sleep(2000)]) } catch (_) {}
    }
    if (this.ownsServer&&this.serverJob) try { await Promise.race([fetch(this.httpBase + "/__stop",{headers:{"X-Mt-Key":this.serverKey}}), sleep(800)]) } catch (_) {}
    try { await Promise.race([this.serverJob?.stop() ?? Promise.resolve(), sleep(1500)]) } catch (_) {}
    await sleep(100)
    try { this.wv?.dispose() } catch (_) {}
    this.wv = null
    this.serverJob=null
    this.ownsServer=false
    this.serverKey=''
    this.booted=false
    this.verifiedAt=0
    this.startedWithDaemon=false
    this.bootMode=null
    this.diskInfo=null
    this.lastEvalError=''
  }
}

export function sleep(ms: number) {
  return new Promise<void>((r) => { setTimeout(() => r(), ms) })
}
