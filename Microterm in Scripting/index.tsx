import {setupReady,manualSetup,blockedSetup} from './setupState'
import {presentSetup} from './setupView'
import {SettingsView,type SettingAction} from './settingsView'
import {DaemonUnavailable} from './session'
import {browseNative,storageUI} from './workspaceSettings'
import {current} from './generation'
import {readExit} from './commandResult'
import {ExecBudget,BeforeSubmission} from './execBudget'
import { MirrorError } from './bootstrap'
import {ALPINE,DEBIAN,selectedPack,choosePack,packName} from './distro'
import {
  Script,
  Navigation,
  WebView,
  NavigationStack,
  Button,
  Text,
  useState,
  DirectoryBrowserView,
} from "scripting"
// UIKit 懒加载测试：暂时不顶层 import UIKit
import {
  SANDBOX_DIR,
  buildBootScript,
  wsDelete,
  wsList,
  wsReadText,
  wsStat,
} from "./sandbox"
import {fakeIPEnabled, setFakeIPEnabled} from './fakeIP'
import {
  MicrotermSession,
  DEFAULT_PORT,
  SITE_ROOT,
  sleep,
} from "./session"
import { SKILL_NAME, SKILL_DESCRIPTION, buildSkillInstructions } from "./skill"
import { t } from "./i18n"
import { backupUI, type BackupMode } from './backup'
import { RAM_OPTIONS, nativeFloor, resourceSettings, saveResources, validNativeSize } from "./resources"
import {
  WORKSPACE_MIRROR_DIR,
  pullWorkspaceToMirror,
  pushMirrorToWorkspace,
} from "./workspace"

// ---------------------------------------------------------------------------
// Full-screen, immersive terminal page (no navigation bar / rounded sheet).
// ---------------------------------------------------------------------------

let dismissUI: (() => void) | null = null
let uiPresented = false
let uiPromise: Promise<void> | null = null

// Module-level handles used by the "park the WebView offscreen" logic below.
let editingWorkspace=false
let activeSessionRef: MicrotermSession | null = null
let allowPark = false
let parkDisabled = false

// Stealth keep-alive: while a service `exec` runs (or after the terminal UI is hidden)
// the VM page must be "visible" or WebKit throttles it. The WebView is parked in an
// offscreen, touch-transparent UIWindow (`userInteractionEnabled = false`, 1x1 frame
// far offscreen) whose JSX host was created early in the instance's initial run
// (`warmStealthHost`). Scripting 9.0.0+ allows UIKit + JSX hosts in ScriptSession-
// cold-started instances too, so this is the only mechanism.
let stealthWindow: any = null
let stealthHost: any = null
let stealthPresented = false
let stealthParked = false
let objcRuntimeState: boolean | null = null
let uikitMod: any = null

// UIKit objects warmed in the instance's initial run; reused later to park the WebView.
let stealthPre: { win: any; host: any; used: boolean } | null = null

async function ensureObjcRuntime(): Promise<boolean> {
  if (objcRuntimeState !== null) return objcRuntimeState
  try {
    const granted = await Script.requestAccess(["objcRuntime"])
    objcRuntimeState = granted.includes("objcRuntime")
  } catch (_) {
    objcRuntimeState = false
  }
  return objcRuntimeState
}

function MicrotermPage(props: { controller: WebViewController; registerDismiss?: (fn: () => void) => void }) {
  const dismiss = Navigation.useDismiss()
  props.registerDismiss?.(dismiss)
  return (
    <WebView
      controller={props.controller}
      ignoresSafeArea
      statusBarHidden
      preferredColorScheme="dark"
    />
  )
}

/** Present the terminal UI. Resolves when the user closes it; service stays alive. */
function openFullscreenUI(controller: WebViewController): Promise<void> {
  if (uiPresented && uiPromise) return uiPromise
  uiPresented = true
  const p = Navigation.present({
    element: <MicrotermPage controller={controller} registerDismiss={(fn: () => void) => { dismissUI = fn }} />,
    modalPresentationStyle: "fullScreen",
    modalTransitionStyle: "coverVertical",
    swipeBackBehavior: "dismiss",
  }).then(
    () => { uiPresented = false; dismissUI = null; uiPromise = null; void maybeParkWebView() },
    () => { uiPresented = false; dismissUI = null; uiPromise = null; void maybeParkWebView() }
  )
  uiPromise = p
  return p
}

/**
 * After the terminal UI is hidden (in-page hide button / swipe), keep the VM WebView
 * "visible" to WebKit by parking it in an offscreen, touch-transparent UIWindow, so the
 * VM keeps running at full speed while the user is elsewhere in the app.
 */
async function maybeParkWebView(): Promise<void> {
  if (!allowPark || parkDisabled) return
  const s = activeSessionRef
  if (!s || !s.wv) return
  if (uiPresented || stealthPresented) return
  await sleep(350)
  if (uiPresented || stealthPresented) return
  if (!s.wv) return
  const ok = await tryUIKitStealth(s.wv)
  if (ok) stealthParked = true
  dbg("park webview: " + (ok ? "ok" : "failed"))
}

async function warmStealthHost(): Promise<void> {
  if (stealthPre) return
  let step = "import"
  try {
    const UI: any = await import("UIKit")
    uikitMod = UI
    dbg("warm: uikit imported")
    step = "objc"
    if (!(await ensureObjcRuntime())) { dbg("warm: no objcRuntime"); return }
    step = "app"
    const app: any = UI.getClass("UIApplication").send("sharedApplication")
    step = "scenes"
    const scenesSet = app.send("connectedScenes")
    const scenes = scenesSet && typeof scenesSet.send === "function" ? scenesSet.send("allObjects") : scenesSet
    const scene = Array.isArray(scenes) && scenes.length > 0 ? scenes[0] : null
    if (!scene) { dbg("warm: no scene"); return }
    step = "win"
    const win: any = UI.getClass("UIWindow").alloc().initWithWindowScene(scene)
    try { win.backgroundColor = UI.UIColor.clearColor } catch (_) {}
    try { win.userInteractionEnabled = false } catch (_) {}
    step = "host"
    const host: any = new UI.UIHostingController(<Text> </Text>)
    step = "view"
    const hv: any = host.view
    if (hv) {
      try { hv.frame = { x: -3000, y: -3000, width: 120, height: 120 } } catch (_) {}
      step = "addSubview"
      try { win.addSubview(hv) } catch (_) {}
    }
    step = "hidden"
    win.hidden = true
    stealthPre = { win, host, used: false }
    dbg("warm: uikit host ready")
  } catch (e) {
    dbg("warm: uikit host failed at [" + step + "]: " + String(e))
  }
}

async function tryUIKitStealth(controller: WebViewController): Promise<boolean> {
  const pre = stealthPre
  if (pre) {
    try {
      pre.host.rootView = <WebView controller={controller} />
      pre.used = true
      try { pre.win.hidden = false } catch (_) {}
      stealthWindow = pre.win
      stealthHost = pre.host
      stealthPresented = true
      return true
    } catch (e) {
      dbg("park rootView err: " + String(e))
      return false
    }
  }
  if (!(await ensureObjcRuntime())) return false
  try {
    const UI: any = await import("UIKit")
    const app: any = UI.getClass("UIApplication").send("sharedApplication")
    const scenesSet = app.send("connectedScenes")
    const scenes = scenesSet && typeof scenesSet.send === "function" ? scenesSet.send("allObjects") : scenesSet
    const scene = Array.isArray(scenes) && scenes.length > 0 ? scenes[0] : null
    if (!scene) return false
    const win: any = UI.getClass("UIWindow").alloc().initWithWindowScene(scene)
    try { win.backgroundColor = UI.UIColor.clearColor } catch (_) {}
    const el = <WebView controller={controller} />
    const host = new UI.UIHostingController(el)
    const hv: any = (host as any).view
    if (hv) {
      try { hv.frame = { x: -3000, y: -3000, width: 120, height: 120 } } catch (_) {}
    }
    if (hv) win.addSubview(hv)
    try { win.userInteractionEnabled = false } catch (_) {}
    win.hidden = false
    stealthWindow = win
    stealthHost = host
    stealthPresented = true
    return true
  } catch (e) {
    dbg("uikit stealth unavailable: " + String(e))
    return false
  }
}

async function holdStealthVisible(controller: WebViewController | null): Promise<void> {
  if (!controller || uiPresented || stealthPresented) return
  if (await tryUIKitStealth(controller)) {
    await sleep(120)
    return
  }
  dbg("stealth unavailable; running without")
}

function releaseStealth(): void {
  if (!stealthPresented) return
  stealthPresented = false
  stealthParked = false
  try { if (stealthWindow) stealthWindow.hidden = true } catch (_) {}
  try { if (stealthWindow && stealthWindow.removeFromSuperview) stealthWindow.removeFromSuperview() } catch (_) {}
  stealthWindow = null
  stealthHost = null
  const pre = stealthPre
  if (pre && pre.used) {
    pre.used = false
    try { pre.host.rootView = <Text> </Text> } catch (e) { dbg("park reset err: " + String(e)) }
  }
}

// ---------------------------------------------------------------------------
// Audio gate watchdog
// Page audio is what keeps the WebContent process "audible" (foreground process
// assertion) in background, but WebKit turns audible pages into a non-mixable
// Playback AVAudioSession which interrupts other apps' audio. So the page's silent
// keep-alive clip only plays while no other app is playing audio
// (`AVAudioSession.isOtherAudioPlaying`); otherwise the VM runs throttled in
// background but we never cut off the user's music.
// ---------------------------------------------------------------------------

let audioGateTimer: any = null
let audioGateRunning = false
let audioGateLast: boolean | null = null

function otherAudioPlaying(): boolean | null {
  try {
    const UI = uikitMod
    if (!UI) return null
    const sess = UI.getClass("AVAudioSession").send("sharedInstance")
    return Boolean(sess.send("isOtherAudioPlaying"))
  } catch (_) {
    return null
  }
}

async function audioGateTick(s: MicrotermSession): Promise<void> {
  if (!audioGateRunning) return
  const wv = s.wv
  if (!wv) return
  if (audioGateLast === true) {
    // Gate is ON: `isOtherAudioPlaying` is polluted while our own page audio plays, so
    // watch the audio element instead. If it was paused (another app started playing
    // and interrupted us), turn the gate off and re-evaluate on the next ticks.
    let playing = false
    try {
      playing = Boolean(await wv.evaluateJavaScript("return (window.__mtAudio && !window.__mtAudio.paused && !window.__mtAudio.ended) ? 1 : 0"))
    } catch (_) {
      return
    }
    if (playing) return
    try { await wv.evaluateJavaScript("window.__mtAudioSetAllowed && window.__mtAudioSetAllowed(false); return 1") } catch (_) {}
    audioGateLast = false
    dbg("audio gate: off (page audio stopped)")
    return
  }
  // Gate is OFF: our page audio is silent, so the native flag is reliable.
  const other = otherAudioPlaying()
  if (other === null) return
  if (other) {
    if (audioGateLast !== false) dbg("audio gate: off other=true")
    audioGateLast = false
    return
  }
  try {
    await wv.evaluateJavaScript("window.__mtAudioSetAllowed && window.__mtAudioSetAllowed(true); return 1")
    audioGateLast = true
    dbg("audio gate: on other=false")
  } catch (_) {
    audioGateLast = null
  }
}

function startAudioGate(s: MicrotermSession): void {
  if (audioGateTimer) return
  audioGateRunning = true
  audioGateLast = null
  // WebKit may defer a reply while backgrounded. Do not queue stale checks.
  let busy = false
  const tick = async () => {
    if (busy || !audioGateRunning) return
    busy = true
    try { await audioGateTick(s) } finally { busy = false }
  }
  audioGateTimer = setInterval(() => { void tick() }, 2000)
  void tick()
}

function stopAudioGate(): void {
  audioGateRunning = false
  if (audioGateTimer) { clearInterval(audioGateTimer); audioGateTimer = null }
  audioGateLast = null
}

// ---------------------------------------------------------------------------
// Configuration UI (opened when the user taps the script in the library).
// Adds/updates the Scripting Agent skill through ScriptingAgent and can open
// the full-screen terminal. One script install, no separate skill package.
// ---------------------------------------------------------------------------

interface ConfigUi {
  setForwardLabel: (s: string) => void
  setVm: (s: string) => void
  setSkill: (s: string) => void
  setBusy: (s: string) => void
  setMsg: (s: string) => void
}

let configUi: ConfigUi | null = null
let dismissConfigUI: (() => void) | null = null
let configActions: {
  maintain: () => Promise<void>
  backup: (mode:BackupMode) => Promise<void>
  refresh: () => Promise<void>
  installSkill: () => Promise<void>
  removeSkill: () => Promise<void>
  openTerminal: () => Promise<void>
  browseWorkspace: () => Promise<void>
  storage: () => Promise<void>
  stopSandbox: () => Promise<void>
} | null = null

// Set while the DirectoryBrowserView page is open; fires an async mirror -> OPFS push.
let workspaceBrowserPush: (() => void) | null = null

function WorkspaceBrowserPage() {
  const dismiss = Navigation.useDismiss()
  return (
    <NavigationStack>
      <DirectoryBrowserView
        title="/workspace"
        directoryPath={WORKSPACE_MIRROR_DIR()}
        onFilesChanged={() => { workspaceBrowserPush?.() }}
        toolbar={{
          confirmationAction: <Button title={t("done")} action={() => dismiss()} />,
        }}
      />
    </NavigationStack>
  )
}

// Only display an observed, verified disk. A saved target is not a live disk.
function currentDisk() {
  const disk = activeSessionRef?.status().disk
  if (disk?.verified !== true || !Number.isSafeInteger(disk.size) || disk.size <= 0) return null
  const size = disk.size / (1024 ** 3)
  const native = disk.backend === 'native'
  return {
    label: native ? t('nativeDisk', { size }) + (Number.isSafeInteger(disk.storedBytes)?' · '+(disk.storedBytes/1048576).toFixed(1)+' MiB':'') : `OPFS · ${size} GiB`,
    nativeGiB: native ? Math.ceil(size) : 0,
  }
}

function diskLabel(size: number) {
  return size ? t('nativeDisk', { size }) : t('diskAuto')
}

function ramLabel(size: number) {
  return size===3072?t('ramExperimental'):size ? `${size} MiB` : t('ramAuto')
}

async function chooseDisk(before: ReturnType<typeof resourceSettings>) {
  const floor = nativeFloor(before, currentDisk()?.nativeGiB ?? 0)
  const sizes = [0, 8, 16, 32, 64, 128].filter(n => !n || n >= floor)
  if (validNativeSize(floor) && !sizes.includes(floor)) sizes.splice(1, 0, floor)
  const actions = sizes.map(n => ({ label: diskLabel(n) }))
  actions.push({ label: t('diskCustom') })
  const i = await Dialog.actionSheet({ title: t('dataDisk'), message: t('diskNote'), actions })
  if (i == null || !actions[i]) return
  let size = sizes[i]
  if (i === sizes.length) {
    const input = await Dialog.prompt({
      title: t('dataDisk'), message: t('diskRange'), keyboardType: 'asciiCapableNumberPad',
      defaultValue: floor ? String(floor) : '', selectAll: true,
      cancelLabel: t('resourceCancel'), confirmLabel: t('resourceNext'),
    })
    if (input == null) return
    size = Number(input.trim())
    if (!/^\d+$/.test(input.trim()) || !validNativeSize(size)) throw new Error(t('diskRange'))
  }
  if (size === before.nativeGiB) return
  if (size && size < floor) throw new Error(t('nativeMinimum', { size: floor }))
  const confirmed = await Dialog.confirm({
    title: size && before.nativeGiB ? t('diskGrow', { size }) : t('diskSwitch', { disk: diskLabel(size) }),
    message: t('diskNote') + '\n' + t('resourceNote'),
    cancelLabel: t('resourceCancel'), confirmLabel: t('resourceSave'),
  })
  if (confirmed) saveResources(before, { nativeGiB: size, ramMiB: before.ramMiB }, currentDisk()?.nativeGiB ?? 0)
}

async function chooseRam(before: ReturnType<typeof resourceSettings>) {
  const i = await Dialog.actionSheet({
    title: t('ramLabel'), message: t('ramNote') + '\n' + t('resourceNote'),
    actions: RAM_OPTIONS.map(n => ({ label: ramLabel(n) })),
  })
  if (i == null || RAM_OPTIONS[i] == null || RAM_OPTIONS[i] === before.ramMiB) return
  if(RAM_OPTIONS[i]===3072&&!await Dialog.confirm({title:t('ramExperimental'),message:t('ramWarning'),confirmLabel:t('resourceSave'),cancelLabel:t('resourceCancel')}))return
  saveResources(before, { nativeGiB: before.nativeGiB, ramMiB: RAM_OPTIONS[i] }, currentDisk()?.nativeGiB ?? 0)
}

function forwardDescription(){
  const info=activeSessionRef?.forwarding
  return info?`${info.url} → Linux :${info.guestPort}`:''
}

function ConfigPage() {
  const dismiss = Navigation.useDismiss()
  const [fakeIP, setFakeIP] = useState(fakeIPEnabled())
  const [vm, setVm] = useState<string>(t("vmStopped"))
  const [skill, setSkill] = useState<string>(t("skillChecking"))
  const [busy, setBusy] = useState<string>("")
  const [msg, setMsg] = useState<string>("")

  const disk = currentDisk()
  const ws=activeSessionRef?.status().workspace
  const wsName=ws?.backend==='icloud'?'iCloud':ws?.backend==='app'?'App Group':'OPFS'
  let nextOS=''
  try{nextOS=selectedPack()}catch{}
  let settings: ReturnType<typeof resourceSettings> | null = null
  try { settings = resourceSettings() } catch { /* Show the error, never substitute defaults. */ }

  const [forwardLabel,setForwardLabel]=useState(forwardDescription())
  configUi = { setVm, setSkill, setBusy, setMsg, setForwardLabel }
  dismissConfigUI = dismiss

  const run = (label: string, fn: () => Promise<void>) => {
    if (busy) return
    setMsg("")
    setBusy(label)
    fn().catch(async e=>{
      const message=e instanceof Error?e.message:String(e)
      setMsg(message)
      if(!activeSessionRef?.wv)configUi?.setVm(t('vmStopped'))
      await Dialog.alert({message,buttonLabel:t('done')})
    }).finally(()=>setBusy(''))
  }

  const running=Boolean(activeSessionRef?.wv||activeSessionRef?.serverJob)
  const installed=skill===t('skillStateInstalled')||skill===t('skillStateInstalledRename',{name:SKILL_NAME})
  const next=nextOS?packName(nextOS):t('distroInvalid')
  const actual=activeSessionRef?.status().packId
  const select=(id:SettingAction)=>{
    const actions=configActions
    if(!actions||busy)return
    switch(id){
      case 'terminal':return run(t('busyOpenTerminal'),actions.openTerminal)
      case 'storage':return run(t('workspaceStorage'),actions.storage)
      case 'files':return run(t(ws?.mirror===false?'workspacePreview':'busySyncFiles'),actions.browseWorkspace)
      case 'repair':return run(t('runtimeCheck'),actions.maintain)
      case 'stop':return run(t('busyStopSandbox'),async()=>{
        if(running&&await Dialog.confirm({title:t('stopSandbox'),message:t('uiConfirmStop'),cancelLabel:t('resourceCancel'),confirmLabel:t('stopSandbox')}))await actions.stopSandbox()
      })
      case 'install':return run(t('busyAddSkill'),actions.installSkill)
      case 'remove':return run(t('busyRemoveSkill'),async()=>{
        if(installed&&await Dialog.confirm({title:t('removeSkill'),message:t('uiConfirmRemove'),cancelLabel:t('resourceCancel'),confirmLabel:t('removeSkill')}))await actions.removeSkill()
      })
      case 'export':case 'restore':case 'rollback':return run(t(id==='export'?'backupExport':id==='restore'?'backupRestore':'backupBack'),()=>actions.backup(id))
      case 'disk':return run(t('dataDisk'),async()=>{if(settings)await chooseDisk(settings)})
      case 'ram':return run(t('ramLabel'),async()=>{if(settings)await chooseRam(settings)})
      case 'distro':return run(t('distroLabel'),async()=>{
        const pick=await Dialog.actionSheet({title:t('distroLabel'),message:t('distroNote'),actions:[{label:packName(DEBIAN)},{label:packName(ALPINE)}]})
        if(pick!==0&&pick!==1)return
        const target=pick===1?ALPINE:DEBIAN
        if(target!==nextOS&&await choosePack(SITE_ROOT,target,setMsg))setMsg(t('distroSaved'))
      })
      case 'forward':return run(t('forwardTitle'),async()=>{
        const s=activeSessionRef
        if(!s?.booted||!s.localNetwork)throw Error(t('forwardNeedVM'))
        if(forwardLabel!==forwardDescription()){setForwardLabel(forwardDescription());return}
        if(s.forwarding){s.unforward();setMsg(t('forwardClosed'));return}
        const guest=await Dialog.prompt({title:t('forwardGuest'),message:t('forwardNote'),keyboardType:'asciiCapableNumberPad',defaultValue:'8000',selectAll:true,confirmLabel:t('resourceNext'),cancelLabel:t('resourceCancel')})
        if(guest==null)return
        const local=await Dialog.prompt({title:t('forwardHost'),message:t('forwardRange'),keyboardType:'asciiCapableNumberPad',defaultValue:guest.trim(),selectAll:true,confirmLabel:t('forwardStart'),cancelLabel:t('resourceCancel')})
        if(local==null)return
        await s.forward(guest.trim(),local.trim())
      })
    }
  }
  return <SettingsView os={running&&actual?packName(actual):next} next={next} vm={vm} running={running}
    ready={!!activeSessionRef?.booted} currentDisk={disk?.label} workspace={wsName} native={ws?.mirror===false}
    cold={!!ws?.coldOnly} disk={settings?diskLabel(settings.nativeGiB):undefined} memory={settings?ramLabel(settings.ramMiB):undefined}
    forwarding={forwardLabel} fake={fakeIP} skill={skill} installed={installed}
    managed={skill===t('skillStateUnavailable')||skill===t('skillStatePackage')||skill===t('skillChecking')}
    busy={busy} notice={msg} onSelect={select} onClose={()=>dismiss()}
    onAppear={()=>{dbg('config appear');void configActions?.refresh()}}
    onFake={value=>{if(!setFakeIPEnabled(value)){setMsg(t('fakeIPError'));return}setFakeIP(value);setMsg('')}}/>
}

function normalizeFiles(raw: any): Record<string, string> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const keys = Object.keys(raw)
  if (keys.length === 0) return null
  const out: Record<string, string> = {}
  for (const k of keys) out[k] = String(raw[k])
  return out
}

function normalizeReadList(raw: any): string[] {
  if (!raw) return []
  if (Array.isArray(raw)) return raw.map((x) => String(x))
  return [String(raw)]
}

function isFalsy(v: any): boolean {
  return /^(0|false|off|no)$/i.test(String(v).trim())
}
function enabled(v:unknown){
  return /^(1|true|on|yes)$/i.test(String(v).trim())
}

// ---------------------------------------------------------------------------
// Entry: registers the public ScriptSession service first, then either runs
// headless in the background (cold-started by another script's call), shows the
// configuration UI (user tapping the script), or runs a one-shot automation mode.
// ---------------------------------------------------------------------------

function dbg(line: string): void {
  try {
    FileManager.appendTextSync(FileManager.appGroupDocumentsDirectory + "/microterm-local/svc.log", new Date().toISOString() + " " + line + "\n")
  } catch (_) {}
}

// Keep the app alive in the background so the service / VM is not suspended when the
// user leaves Scripting. Uses Scripting's BackgroundKeeper (audio keep-alive request),
// released on stop. System may still suspend/terminate; network may still fail.
let backgroundKeeperOn = false
async function enableBackgroundKeeper(): Promise<void> {
  try {
    if (typeof BackgroundKeeper === "undefined") { dbg("background keeper unavailable"); return }
    const ok = await BackgroundKeeper.keepAlive("audio")
    backgroundKeeperOn = Boolean(ok)
    dbg("background keeper: " + String(ok))
  } catch (e) {
    dbg("background keeper err: " + String(e))
  }
}
async function disableBackgroundKeeper(): Promise<void> {
  if (!backgroundKeeperOn) return
  backgroundKeeperOn = false
  try {
    if (typeof BackgroundKeeper !== "undefined") await BackgroundKeeper.stopKeepAlive()
    dbg("background keeper released")
  } catch (e) {
    dbg("background keeper stop err: " + String(e))
  }
}

/** Skill names used by earlier versions of this script (renamed in place on update). */
const LEGACY_SKILL_NAMES = ["Microterm Sandbox"]

function findAgentSkill(list: any[]): any {
  const names = [SKILL_NAME].concat(LEGACY_SKILL_NAMES)
  for (const n of names) {
    const found = list.find((x: any) => x.name === n)
    if (found) return found
  }
  return null
}

/** Create or update the Scripting Agent skill that documents this sandbox. */
async function syncAgentSkill(cliPath: string): Promise<string> {
  if (typeof ScriptingAgent === "undefined") throw new Error(t("errNoScriptingAgent"))
  const acc = await Script.requestAccess(["scriptingAgent", "scriptingAgentSkills"])
  if (!acc.includes("scriptingAgent")) throw new Error(t("errAgentPermission"))
  const instructions = buildSkillInstructions(cliPath)
  const list = await ScriptingAgent.listSkills({ includeDisabled: true })
  const found = findAgentSkill(list)
  if (found && found.isUserManaged) {
    const cur = await ScriptingAgent.getSkill(found.id)
    const rename = cur.name !== SKILL_NAME
    if (!rename && cur.instructions === instructions && cur.description === SKILL_DESCRIPTION) return t("skillUpToDate")
    const changes: Record<string, any> = { description: SKILL_DESCRIPTION, instructions }
    if (rename) changes.name = SKILL_NAME
    try {
      await ScriptingAgent.updateSkill(found.id, { revision: cur.revision, changes })
    } catch (e) {
      if (!rename) throw e
      // Name changes are not supported everywhere: keep the old name, refresh the content.
      delete changes.name
      await ScriptingAgent.updateSkill(found.id, { revision: cur.revision, changes })
    }
    return rename ? t("skillUpdatedRenamed", { name: SKILL_NAME }) : t("skillUpdated", { name: SKILL_NAME })
  }
  try {
    await ScriptingAgent.createSkill({ name: SKILL_NAME, description: SKILL_DESCRIPTION, instructions })
    dbg("skill created")
    return t("skillAdded", { name: SKILL_NAME })
  } catch (e) {
    if (found && !found.isUserManaged) {
      throw new Error(t("errSkillNameTaken", { name: found.name, error: String(e) }))
    }
    throw e
  }
}

async function main() {
  const params = (Script.queryParameters || {}) as Record<string, any>
  if (params.__ping) { Script.exit("pong");return }
  const launch=Script.invocation.source
  let route:((message:any,request:any)=>Promise<any>)|undefined
  let registered=false
  let ready=false,readError=''
  try{ready=setupReady()}catch(e){readError=String(e)}
  if(!ready){
    const denied=blockedSetup()
    if(launch==='scriptSessionCall'){
      // Never start a VM just to report pending setup. Let the reply settle first.
      setTimeout(()=>Script.exit(),10000)
      let replied=false
      ScriptSession.serve(async()=>{
        if(!replied){replied=true;setTimeout(()=>Script.exit(),450)}
        return denied
      })
      return
    }
    if(!manualSetup(launch,params)){Script.exit(JSON.stringify(denied));return}
    try{
      if(readError)throw Error(readError)
      for(let i=0;!registered;i++){
        try{ScriptSession.serve(async(m,r)=>route?route(m,r):denied);registered=true}
        catch(e:any){
          if(i>=4||!(String(e?.code||e).includes('SCRIPT_SESSION_BUSY')))throw e
          await sleep(180)
        }
      }
      if(!await presentSetup()){
        Script.exit(JSON.stringify({...denied,cancelled:true}));return
      }
      if(!setupReady())throw Error(t('resourceSaveError'))
    }catch(e){
      await Dialog.alert({message:String(e),buttonLabel:t('done')})
      Script.exit(JSON.stringify(denied));return
    }
  }
  if (params.skillSync) {
    try {
      const cliPath = String(Script.directory || (FileManager.scriptsDirectory + "/Microterm in Scripting")).replace(/\/+$/, "") + "/mt_call.tsx"
      Script.exit(JSON.stringify({ ok: true, message: await syncAgentSkill(cliPath) }))
    } catch (e: any) {
      Script.exit(JSON.stringify({ ok: false, error: String((e && e.message) || e) }))
    }
    return
  }
  dbg("main start source=" + String((Script.invocation as any)?.source) + " headlessParam=" + String(params.headless))
  const source = String((Script.invocation as any)?.source || "other")
  const networkMode = String(params.network ?? '').toLowerCase()
  const localNetwork = networkMode !== 'off' && !isFalsy(params.net)
  if (networkMode === 'local' && isFalsy(params.net)) {
    Script.exit(JSON.stringify({ ok: false, error: 'Conflicting network options: network=local and net=off' }))
    return
  }
  if (!['', 'local', 'off'].includes(networkMode)) {
    Script.exit(JSON.stringify({ ok: false, error: 'Use network=local or network=off' }))
    return
  }
  const port = Number(params.port || DEFAULT_PORT)
  const ephemeral = enabled(params.ephemeral)
  const runScript = typeof params.run === 'string' ? params.run : ''
  const wantRun = runScript.length > 0
  const runId = String(Date.now())
  const filesMap = normalizeFiles(params.files)
  const readList = normalizeReadList(params.read)
  const doReset = enabled(params.reset)
  const doFresh = enabled(params.fresh)
  const clearPack = enabled(params.clearPackCache)
  const doPresent = !isFalsy(params.present)
  const resume = !isFalsy(params.allowResume)
  const service = enabled(params.service)
  const packId = params.pack ? String(params.pack) : undefined
  const headless = enabled(params.headless) || source === "scriptSessionCall"

  const reinit=enabled(params.reinit)
  if(headless&&(reinit||doReset||doFresh||clearPack)){
    Script.exit(JSON.stringify({ok:false,error:t('mirrorHint')}));return
  }
  let session: MicrotermSession | null = null
  let stopping = false
  let openSettings:(()=>Promise<void>)|undefined
  let lastError = ""
  let bootTask: Promise<void> | undefined
  let startupStage = headless ? 'starting' : 'interactive'

  const shutdownAll = async () => {
    if (stopping) return
    stopping = true
    parkDisabled = true
    allowPark = false
    try { releaseStealth() } catch (_) {}
    try { stopAudioGate() } catch (_) {}
    try { dismissUI?.() } catch (_) {}
    try { await disableBackgroundKeeper() } catch (_) {}
    const mounted=session?.booted
    try { await session?.shutdown() } catch (_) {}
    const diskClose=session?.diskCloseState
    if(mounted&&diskClose!=='closed'&&configUi)await Dialog.alert({message:t('diskCloseUnknown'),buttonLabel:t('done')})
    Script.exit(JSON.stringify({ ok: !mounted||diskClose==='closed', closed: true,diskClose }))
  }

  const handler = async (message: any, _request: any) => {

    const cmd = message && typeof message === "object" ? String(message.command || "") : ""
    if (!session) throw new Error("Microterm session not initialized")
    if((session.repairing||editingWorkspace||stopping)&&cmd!=='status')throw Error(t('runtimeBusy'))
    if(bootTask && ['commandResult','start','readFile','writeFile','list','delete'].includes(cmd)){
      await bootTask
      if(stopping)throw Error('Service stopping')
      if(startupStage==='failed')throw Error(lastError||'Startup failed')
    }
    switch (cmd) {
      case "status": {
        const st: Record<string, any> = { ...session.status(), startupStage, presented: uiPresented, parked: stealthParked }
        if (lastError) st.error = lastError
        try { if (typeof BackgroundKeeper !== "undefined") st.background = await BackgroundKeeper.getState() } catch (_) {}
        return st
      }
      case "start": {
        await session.start({ installDaemon: true })
        const booted = await session.waitBooted(180000,true)
        if(!booted)throw Error(session.bootTimeout())
        lastError=''
        return { ...session.status(), booted, presented: uiPresented }
      }
      case 'forward':
        if(stopping||message.host!==undefined||message.address!==undefined)throw Error(t('forwardNeedVM'))
        return {...await session.forward(message.guestPort,message.localPort)}
      case 'unforward':return {closed:session.unforward()}
      case "commandResult":
        return {...await session.commandResult(String(message.commandId||''),Number(message.maxOutputChars))}
      case "exec": {
        const budget=new ExecBudget(message.deadlineAt)
        if(Number.isSafeInteger(message.sentAt))budget.phases.dispatch=Math.max(0,budget.start-message.sentAt)
        let held=false
        try {
          budget.check('dispatch')
          if(bootTask){
            await budget.ready('startup',bootTask)
            if(stopping||startupStage==='failed')throw Error(lastError||'Service stopping')
          }
          budget.check('runtime')
          await budget.ready('runtime',session.start({ installDaemon: true }))
          if (message.stealth !== false) {held=true;await holdStealthVisible(session.wv)}
          budget.mark('attach')
          const r = await session.exec(String(message.cmd || ""), {
            budget,
            timeoutMs: message.timeoutMs ? Number(message.timeoutMs) : undefined,
            cwd: message.cwd ? String(message.cwd) : undefined,
            maxOutputChars: message.maxOutputChars ? Number(message.maxOutputChars) : undefined,
          })
          budget.mark('reply')
          return {...r,phasesMs:budget.phases}
        } catch(e) {
          if(e instanceof BeforeSubmission)return {...budget.expired(e.stage),startupStage,daemonProbe:session.daemonStatus()}
          if(e instanceof DaemonUnavailable){
            budget.mark('ready')
            return {state:'not_submitted',submitted:false,commandOk:false,exitCode:-1,output:'',truncated:false,
              timedOut:e.timedOut,...(e.timedOut?{timeoutStage:'daemon'}:{}),resultError:'daemon_unavailable',
              daemonProbe:session.daemonStatus(),phasesMs:budget.phases,ms:Date.now()-budget.start,startupStage}
          }
          throw e
        } finally {
          if (held&&!stealthParked) releaseStealth()
        }
      }
      case "writeFile":
        await session.writeFile(
          String(message.path || ""),
          String(message.data || ""),
          message.encoding === "base64" ? "base64" : "text"
        )
        return { ok: true }
      case "readFile": {
        const r = await session.readFile(String(message.path || ""), {
          encoding: message.encoding === "base64" ? "base64" : "text",
          maxChars: message.maxChars ? Number(message.maxChars) : undefined,
        })
        return { data: r.data, truncated: r.truncated }
      }
      case "list": {
        const entries = await session.list(
          message.path ? String(message.path) : "",
          message.depth === undefined ? 2 : Number(message.depth)
        )
        return { entries }
      }
      case "delete":
        return { result: await session.remove(String(message.path || "")) }
      case "evaljs": {
        const wv = (session as any).wv
        if (!wv) throw new Error("no wv")
        const code = String(message.code || "return 1")
        try {
          return { result: await wv.evaluateJavaScript(code) }
        } catch (e) {
          return { error: String(e) }
        }
      }
      case "settings": {
        if(!openSettings||uiPresented||stopping)throw Error(t('runtimeBusy'))
        void openSettings().catch(e=>dbg('settings: '+String(e)))
        return {requested:true}
      }
      case "show": {
        releaseStealth()
        await session.start({ installDaemon: true })
        startAudioGate(session)
        if (!uiPresented && session.wv) {
          const wv = session.wv
          void openFullscreenUI(wv)
          // Safety net: presenting JSX from a service callback may fail silently
          // (hosting context restriction). If the UI did not come up, re-park the
          // WebView so the audio keep-alive / VM are not left throttled.
          setTimeout(async () => {
            if (!uiPresented && session && session.wv === wv && !stealthPresented) {
              const ok = await tryUIKitStealth(wv)
              if (ok) stealthParked = true
              dbg("show fell back to park: " + String(ok))
            }
          }, 2000)
        }
        return { presented: true }
      }
      case "hide": {
        try { releaseStealth() } catch (_) {}
        try { dismissUI?.() } catch (_) {}
        // Re-park offscreen right away: the page must stay "visible" to WebKit so the
        // silent audio keep-alive (audible foreground assertion) keeps running.
        if (session.wv) {
          const ok = await tryUIKitStealth(session.wv)
          if (ok) stealthParked = true
          dbg("hide re-park: " + String(ok))
        }
        return { presented: false }
      }
      case "stop": {
        setTimeout(() => { void shutdownAll() }, 120)
        return { stopping: true }
      }
      default:
        throw new Error("Unknown command: " + (cmd || "(empty)"))
    }
  }

  try {
    if(!registered)ScriptSession.serve(handler)
    dbg("serve ok")
  } catch (e) {
    lastError = "ScriptSession.serve failed: " + String(e)
    dbg("serve fail: " + String(e))
    // A second main cannot own the same origin. Never start a second Node or
    // touch OPFS, even when registration failed for an unrelated reason.
    if (!headless && Object.keys(params).length === 0) {
      try {
        const existing: any = await ScriptSession.call({name: SKILL_NAME, message: {command:'status'}, timeout: 3500})
        if (existing?.port === port && existing.started && !existing.error) {
          if (!existing.presented) await ScriptSession.call({name: SKILL_NAME, message:{command:'settings'}, timeout: 8000})
          Script.exit(JSON.stringify({ok:true, reused:true}))
          return
        }
      } catch (err) { dbg('existing session: ' + String(err)) }
    }
    Script.exit(JSON.stringify({ok:false, error:lastError}))
    return
  }

  session = new MicrotermSession({
    useWorkspaceSelection:true,
    localNetwork,
    port,
    ephemeral,
    packId,
    ramMiB: params.ramMiB === undefined ? undefined : Number(params.ramMiB),
    guardedResume: !ephemeral && resume && !wantRun && !doReset && !doFresh && !clearPack && !filesMap,
    reinit,
    disableSnapshots: !resume,
    onProgress: (t: string) => {
      if (uiPresented && session?.wv) void session.updatePageProgress(t)
    },
    onPageHide: () => {
      try { dismissUI?.() } catch (_) {}
    },
  })
  activeSessionRef = session
  route=handler

  let keepAlive=headless
  function configure(s:MicrotermSession){
      allowPark = true
      const cliPath = String(Script.directory || (FileManager.scriptsDirectory + "/Microterm in Scripting")).replace(/\/+$/, "") + "/mt_call.tsx"
      let configPresenting = false

      const describeVm = (): string => {
        if (s.booted) return t("vmReady")
        if (s.wv) return t("vmStarting")
        if (s.serverJob) return t("vmServiceStarted")
        return t("vmStopped")
      }

      const refreshSkill = async (): Promise<void> => {
        try {
          if (typeof ScriptingAgent === "undefined") {
            configUi?.setSkill(t("skillStateUnavailable"))
            return
          }
          const list = await ScriptingAgent.listSkills({ includeDisabled: true })
          const found = findAgentSkill(list)
          if (!found) configUi?.setSkill(t("skillStateNone"))
          else if (found.isUserManaged) configUi?.setSkill(found.name === SKILL_NAME ? t("skillStateInstalled") : t("skillStateInstalledRename", { name: SKILL_NAME }))
          else configUi?.setSkill(t("skillStatePackage"))
        } catch (e) {
          configUi?.setSkill(t("skillStateUnauthorized"))
        }
      }

      const installSkill = async (): Promise<void> => {
        const msg = await syncAgentSkill(cliPath)
        configUi?.setMsg(msg)
        await refreshSkill()
      }

      const removeSkill = async (): Promise<void> => {
        if (typeof ScriptingAgent === "undefined") throw new Error(t("errNoScriptingAgent"))
        const acc = await Script.requestAccess(["scriptingAgent", "scriptingAgentSkills"])
        if (!acc.includes("scriptingAgent")) throw new Error(t("errAgentPermission"))
        const list = await ScriptingAgent.listSkills({ includeDisabled: true })
        const found = findAgentSkill(list)
        if (!found) {
          configUi?.setMsg(t("skillNotFound", { name: SKILL_NAME }))
          return
        }
        if (!found.isUserManaged) {
          configUi?.setMsg(t("skillFromPackage", { name: found.name }))
          return
        }
        const removed = await ScriptingAgent.deleteSkill(found.id)
        configUi?.setMsg(removed ? t("skillRemoved", { name: found.name }) : t("cancelled"))
        await refreshSkill()
      }

      const maintain = async () => {
        s.onProgress=text=>configUi?.setVm(text)
        try{
          const result=await s.maintain(async reason=>!!await Dialog.confirm({
            title:t('runtimeAction'),message:reason.replace(t('mirrorHint'),'').trim()+'\n\n'+t('runtimeNote'),
            confirmLabel:t('runtimeConfirm'),cancelLabel:t('resourceCancel')
          }))
          configUi?.setMsg(result)
          if(result!==t('cancelled'))await Dialog.alert({message:result,buttonLabel:t('done')})
        }finally{configUi?.setVm(describeVm())}
      }
      const launch=async (fn:()=>Promise<void>)=>{
        try{await fn()}catch(e){
          configUi?.setVm(describeVm())
          if(!(e instanceof MirrorError))throw e
          await maintain()
        }
      }
      const openTerminal = async (): Promise<void> => {
        const acc = await Script.requestAccess(["fileSystem"])
        if (!acc.includes("fileSystem")) throw new Error(t("errFilePermission"))
        if (s.wv) {
          releaseStealth()
          await openFullscreenUI(s.wv)
          configUi?.setVm(describeVm())
          return
        }
        configUi?.setVm(t("vmStarting"))
        dbg("open terminal")
        s.onProgress = text => configUi?.setVm(text)
        await s.start({
          installDaemon: true,
          progressPage: true,
          onWebView: (wv) => {
            configUi?.setVm(t("vmStarting"))
            if (!uiPresented) void openFullscreenUI(wv)
          },
        })
        if (s.guardedResume && s.wv && !uiPresented) void openFullscreenUI(s.wv)
        startAudioGate(s)
        void (async () => {
          const ok = await s.waitBooted(180000,true)
          configUi?.setVm(ok ? t("vmReady") : s.bootTimeout())
        })().catch(e=>{configUi?.setVm(t('vmBootTimeout'));configUi?.setMsg(String(e))})
      }

      let exitRequested = false
      const stopSandbox = async (): Promise<void> => {
        exitRequested = true
        if(keepAlive){try{dismissConfigUI?.()}catch{};await shutdownAll();return}
        parkDisabled = true
        allowPark = false
        try { releaseStealth() } catch (_) {}
        try { stopAudioGate() } catch (_) {}
        try { dismissUI?.() } catch (_) {}
        try { await disableBackgroundKeeper() } catch (_) {}
        const mounted=s.booted
        try { await s.shutdown() } catch (_) {}
        if(mounted&&s.diskCloseState!=='closed')await Dialog.alert({message:t('diskCloseUnknown'),buttonLabel:t('done')})
        configUi?.setVm(t("vmStoppedAfter"))
        try { dismissConfigUI?.() } catch (_) {}
      }

      let pushChain: Promise<void> = Promise.resolve()
      const schedulePush = () => {
        pushChain = pushChain.then(async () => {
          try {
            const r = await pushMirrorToWorkspace(s)
            if (r.uploaded || r.deleted) dbg("workspace push uploaded=" + r.uploaded + " deleted=" + r.deleted)
          } catch (e) { dbg("workspace push err: " + String(e)) }
        })
      }

      const browseWorkspace = async (): Promise<void> => {
        if(s.nativeWorkspace)return browseNative()
        const acc = await Script.requestAccess(["fileSystem"])
        if (!acc.includes("fileSystem")) throw new Error(t("errFilePermission"))
        if (!s.wv) {
          configUi?.setVm(t("vmStartingService"))
          await s.start({ installDaemon: true })
          configUi?.setVm(describeVm())
        }
        startAudioGate(s)
        dbg("workspace pull start")
        const r = await pullWorkspaceToMirror(s)
        dbg("workspace pull files=" + r.files + " skipped=" + r.skipped)
        configUi?.setMsg(t("wsSynced", { files: r.files, skipped: r.skipped ? t("wsSyncedSkipped", { n: r.skipped }) : "" }))
        workspaceBrowserPush = () => { schedulePush() }
        try {
          await Navigation.present(<WorkspaceBrowserPage />)
        } finally {
          workspaceBrowserPush = null
          await pushChain
        }
        try {
          const r2 = await pushMirrorToWorkspace(s)
          if (r2.uploaded || r2.deleted) {
            dbg("workspace final push uploaded=" + r2.uploaded + " deleted=" + r2.deleted)
            configUi?.setMsg(t("wsSyncedBack", { uploaded: r2.uploaded, deleted: r2.deleted }))
          }
        } catch (e) { dbg("workspace final push err: " + String(e));throw Error(t('workspaceSyncFailed')) }
      }

      configActions = {
        refresh: async () => {
          configUi?.setVm(describeVm())
          await refreshSkill()
        },
        installSkill,
        removeSkill,
        maintain,
        backup:async mode=>{const prior=current();await backupUI(s,mode);if(current()!==prior)await stopSandbox()},
        storage:async()=>{if(await storageUI(s))await stopSandbox()},
        openTerminal:()=>launch(openTerminal),
        browseWorkspace:async()=>{
          if(editingWorkspace||stopping)throw Error(t('runtimeBusy'))
          editingWorkspace=true
          try{await launch(browseWorkspace)}finally{editingWorkspace=false}
        },
        stopSandbox,
      }

      s.onForwardChange=()=>{if(configPresenting)configUi?.setForwardLabel(forwardDescription())}
      const presentConfig = async (): Promise<void> => {
        if (configPresenting||stopping||uiPresented) return
        configPresenting = true
        try {
          await Navigation.present(<ConfigPage />)
        } finally {
          configPresenting = false
          configUi=null;dismissConfigUI=null
        }
      }

      openSettings=presentConfig
      return {presentConfig,isPresenting:()=>configPresenting,requestedExit:()=>exitRequested}
  }

  // ---- Headless service: boot in the background, stay alive to serve calls ----
  if (headless) {
    const s = session
    const panel=configure(s)
    dbg("headless branch")

    // A service started by ScriptSession.call() has no UI. When the user taps the
    // running-script indicator in Scripting, Script.onResume fires: bring the
    // terminal UI up (starting the VM first if it is not running yet).
    const presentUiFromResume = async (): Promise<void> => {
      try {
        if (uiPresented||panel.isPresenting()||stopping) return
        if(startupStage==='failed'){await panel.presentConfig();return}
        dbg("resume: presenting terminal ui")
        const granted = await Script.requestAccess(["fileSystem"])
        if (!granted.includes("fileSystem")) {
          throw new Error(t("errFilePermission"))
        }
        allowPark = true
        if (s.guardedResume) await s.start({ installDaemon: true })
        if (s.wv) {
          releaseStealth()
          await openFullscreenUI(s.wv)
          if(!stopping)await panel.presentConfig()
          return
        }
        await s.start({
          installDaemon: true,
          progressPage: true,
          onWebView: (wv) => {
            if (!uiPresented) void openFullscreenUI(wv)
          },
        })
        if(!uiPresented&&s.wv)await openFullscreenUI(s.wv)
        else if(uiPromise)await uiPromise
        if(!stopping)await panel.presentConfig()
      } catch (e) {
        lastError = "resume ui: " + String(e)
        dbg("resume ui err: " + String(e))
        await Dialog.alert({message:String(e),buttonLabel:t('done')})
      }
    }
    try {
      Script.onResume(() => { void presentUiFromResume() })
      dbg("resume hook installed")
    } catch (e) {
      dbg("resume hook failed: " + String(e))
    }

    bootTask = (async () => {
      try {
        startupStage='preparingUI'
        // Warm the offscreen UIKit window/host while we are still in the instance's
        // initial run context (no service request yet): Scripting only allows creating
        // the JSX host there. Later requests only swap `rootView`.
        try { await warmStealthHost() } catch (e) { dbg("warm err: " + String(e)) }
        if(stopping)return
        startupStage='requestingAccess'
        await enableBackgroundKeeper()
        const granted = await Script.requestAccess(["fileSystem"])
        dbg("headless granted=" + granted.join(","))
        if (!granted.includes("fileSystem")) {
          throw new Error(t("errFilePermission"))
        }
        // Compatible snapshots resume via TinyARM's own clock rebasing.
        if(stopping)return
        startupStage='startingRuntime'
        const allowResume = s.guardedResume
        await s.start({ installDaemon: true, progressPage: false, allowResume })
        startupStage='bootingGuest'
        dbg("headless started")
        // Keep the WebView parked in the offscreen (WebKit-visible) 1x1 window for the
        // rest of the service lifetime: the in-page silent audio keep-alive needs a
        // visible page to start, and WebKit then holds a foreground assertion for the
        // WebContent process ("audible" activity) even while the app is backgrounded.
        if (s.wv && !uiPresented) {
          const parked = await tryUIKitStealth(s.wv)
          if (parked) stealthParked = true
          dbg("headless park: " + String(parked))
          startAudioGate(s)
        }
        if(!await s.waitBooted(180000,true))throw Error(s.bootTimeout())
        startupStage='booted'
        dbg("headless booted=" + s.booted)
        // Daemon liveness is verified lazily by exec()/file helpers.
      } catch (e) {
        lastError = String(e)
        startupStage='failed'
        dbg("headless err: " + String(e))
      } finally {
        bootTask=undefined
      }
    })()
    return
  }

  // ---- Interactive / one-shot mode ----
  const waitSecs = Number(params.wait || (wantRun ? 180 : 120))
  const smokeSecs = Number(params.smoke || 0)
  const autoCloseSecs = Number(params.autoClose || 0)
  const settleMs = Number(params.settle || (wantRun ? 2500 : 0))

  const result: Record<string, any> = {
    ok: false,
    os: Device.systemVersion,
    workaround: session.workaround,
    port,
    ephemeral,
    runId: wantRun ? runId : undefined,
  }
  // Plain interactive launch (opened from the app, no one-shot params): show the
  // configuration UI. Closing it keeps a running sandbox alive in the background.
  const interactiveConfig = !doReset && !doFresh && !clearPack && doPresent && !wantRun && smokeSecs <= 0 && autoCloseSecs <= 0 && !service && !filesMap && readList.length === 0
  // One-shot params still force the old headless-ish flow.
  const serviceOnClose = service || (!wantRun && smokeSecs <= 0 && autoCloseSecs <= 0 && doPresent)

  try {
    const granted = await Script.requestAccess(["fileSystem"])
    if (!granted.includes("fileSystem")) {
      throw new Error(t("errFilePermission"))
    }

    let netOpt: boolean | undefined = undefined
    if (params.net !== undefined || networkMode) {
      netOpt = localNetwork
      result.net = netOpt ? "on" : "off"
    }

    // ---- Non-UI automation: mirror sync smoke test ----
    const wsAction = typeof params.wsSync === "string" ? params.wsSync : ""
    if (wsAction) {
      if(session.nativeWorkspace)throw Error(t('workspaceNoMirror'))
      await session.start({ installDaemon: true })
      const out: Record<string, any> = {}
      if (wsAction === "pull" || wsAction === "both") out.pull = await pullWorkspaceToMirror(session)
      if (wsAction === "push" || wsAction === "both") out.push = await pushMirrorToWorkspace(session)
      result.ok = true
      result.wsSync = out
      return
    }

    // Warm up the UIKit offscreen host while we are still in the initial run context
    // (it can only be created here; later callbacks cannot control a JSX host).
    if (interactiveConfig) await warmStealthHost()
    if (interactiveConfig) await enableBackgroundKeeper()

    // ---- Configuration UI flow (default when the user opens the script) ----
    if (interactiveConfig) {
      const s = session
      const {presentConfig,isPresenting,requestedExit}=configure(s)
      // Re-open the config page when the running instance is triggered again
      // (tapping the script card / scripting://run URL) after its UI was closed.
      Script.onResume(() => {
        dbg("config resume")
        if (isPresenting()) return
        void presentConfig().catch((e) => dbg("config re-present err: " + String(e)))
      })

      await presentConfig()
      const exitRequested=requestedExit()
      dbg("config closed exitRequested=" + String(exitRequested))
      if (exitRequested || (!s.wv && (!s.serverJob||s.repairing))) {
        // Let main()'s finally shut everything down and Script.exit.
        result.ok = true
        result.stopped = exitRequested
      } else {
        // Keep the sandbox + ScriptSession service alive in the background.
        keepAlive = true
        void maybeParkWebView()
      }
      return
    }

    const box=wantRun&&(packId||selectedPack())===ALPINE?SANDBOX_DIR+"-alpine":SANDBOX_DIR
    const bootScript = wantRun ? buildBootScript(runScript, runId, box) : ""
    if (wantRun) result.bootScriptInjected = true

    let autoTimer: any = null
    const onWebView = (controller: WebViewController) => {
      if (!doPresent) return
      void openFullscreenUI(controller)
      if (autoCloseSecs > 0 && !autoTimer) {
        const openedAt = Date.now()
        autoTimer = setInterval(() => {
          if (Date.now() - openedAt >= autoCloseSecs * 1000) {
            clearInterval(autoTimer)
            try { dismissUI?.() } catch (_) {}
          }
        }, 500)
      }
    }

    await session.start({
      bootScript: wantRun ? bootScript : "",
      installDaemon: !wantRun,
      progressPage: doPresent,
      onWebView,
      fresh: doFresh,
      reset: doReset,
      clearPack,
      files: filesMap || undefined,
      net: netOpt,
    })

    result.serverReady = Boolean(session.serverJob)
    result.loaded = Boolean(session.wv)
    if (filesMap) result.filesWritten = Object.keys(filesMap)

    const wv = session.wv as WebViewController

    if (wantRun) {
      const donePath = box + "/" + runId + ".done"
      const rcPath = box + "/" + runId + ".rc"
      const started = Date.now()
      let done = false
      let lastStatErr = ""
      while (Date.now() - started < waitSecs * 1000) {
        await sleep(400)
        try {
          if ((await wsStat(wv, donePath)) === "file") { done = true; break }
        } catch (e) {
          lastStatErr = String(e)
        }
      }
      result.runDone = done
      result.runMs = Date.now() - started
      if (lastStatErr) result.statErr = lastStatErr
      if (done) {
        try {
          const code = await readExit(wv,rcPath)
          if(code===null)throw Error('exit_unavailable')
          result.exitCode = code
          try { await wsDelete(wv, donePath); await wsDelete(wv, rcPath) } catch (_) {}
        } catch (e) { result.rcErr = String(e) }
      }
      result.commandOk = done && result.exitCode===0 && !result.rcErr
      result.timedOut = !done
      result.state = !done ? 'unknown' : result.rcErr ? 'result_error' : 'completed'
      if (settleMs > 0) await sleep(settleMs)
    } else if (smokeSecs > 0 || !doPresent) {
      const maxWait = smokeSecs > 0 ? smokeSecs : waitSecs
      const ok = await session.waitBooted(maxWait * 1000,smokeSecs<=0&&!params.wait)
      result.booted = ok
      if(!ok)throw Error(session.bootTimeout())
      if (session.lastEvalError) result.evalError = session.lastEvalError
      if (!doPresent && settleMs <= 0) await sleep(2500)
    }

    if (readList.length > 0) {
      const files: Record<string, string> = {}
      const errors: Record<string, string> = {}
      for (const rel of readList) {
        try { if(session.nativeWorkspace){const v=await session.readFile(rel,{maxChars:16777216});if(v.truncated)throw Error('Read limit');files[rel]=v.data}else files[rel] = await wsReadText(wv, rel) } catch (e) { errors[rel] = String(e) }
      }
      result.files = files
      if (Object.keys(errors).length > 0) result.fileErrors = errors
    }

    if (params.listWorkspace) {
      try { result.workspace = session.nativeWorkspace?await session.list('',64):await wsList(wv) } catch (e) { result.listErr = String(e) }
    }

    if (doPresent) {
      if (autoTimer) clearInterval(autoTimer)
      if (wantRun || smokeSecs > 0 || autoCloseSecs > 0) {
        try { dismissUI?.() } catch (_) {}
      }
      if (uiPromise) await uiPromise
      result.closed = true
    }
    if (serviceOnClose) keepAlive = true
    result.ok = !result.error && (!wantRun || result.commandOk===true)
  } catch (e) {
    result.error = String(e)
    result.diagnostic=session.status().diagnostic
  } finally {
    if (!keepAlive) {
      try { dismissUI?.() } catch (_) {}
      try { releaseStealth() } catch (_) {}
      try { stopAudioGate() } catch (_) {}
      try { await disableBackgroundKeeper() } catch (_) {}
      try { await session.shutdown() } catch (_) {}
      Script.exit(JSON.stringify(result))
    }
  }
}

main()
