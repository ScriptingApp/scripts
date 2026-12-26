// Microterm VM session: local Node server + WebViewController + OPFS workspace bridge + guest daemon.
// Used both for the interactive fullscreen UI and for the headless ScriptSession service.

import {
  SANDBOX_DIR,
  b64ToText,
  clearPackCache,
  deleteSnapshots,
  hasSnapshots,
  metaReadText,
  metaWriteText,
  resetSandbox,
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
import { runBootstrap } from "./bootstrap"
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

export function buildDaemonScript(): string {
  return DAEMON_LINES.join("\n") + "\n"
}

/**
 * Content-addressed daemon script name. The guest keeps the script it runs open
 * for the whole boot (`sh daemon.sh`), and OPFS refuses to rewrite/delete a file
 * another context still holds (InvalidStateError / NoModificationAllowedError),
 * so every distinct script version gets its own file instead of being rewritten.
 */
export function daemonFileName(): string {
  const s = buildDaemonScript()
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
async function ensureDaemonScript(wv: any): Promise<void> {
  const path = SANDBOX_DIR + "/" + daemonFileName()
  let exists = false
  try { exists = (await wsStat(wv, path)) === "file" } catch (_) {}
  if (exists) return
  try {
    await wsWriteText(wv, path, buildDaemonScript())
  } catch (e) {
    let nowExists = false
    try { nowExists = (await wsStat(wv, path)) === "file" } catch (_) {}
    if (!nowExists) throw e
  }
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
export function buildDaemonLoader(): string {
  const name = daemonFileName()
  return [
    "#!/bin/sh",
    "SBX=/workspace/.microterm-sbx",
    // Run a copy from tmpfs so the workspace file on 9p is not held open forever.
    'cp "$SBX/' + name + '" /tmp/.sbx-daemon.sh 2>/dev/null || true',
    'chmod +x /tmp/.sbx-daemon.sh 2>/dev/null || true',
    'nohup /bin/sh /tmp/.sbx-daemon.sh >/dev/null 2>&1 < /dev/null &',
    'echo ready > "$SBX/daemon.boot" 2>/dev/null || true',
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

export interface SessionOptions {
  port?: number
  ephemeral?: boolean
  packId?: string
  onProgress?: (text: string) => void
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
  /** Force a cold boot instead of resuming the VM snapshot (avoids the stale snapshot clock). */
  allowResume?: boolean
  files?: Record<string, string>
  /** undefined = leave cookies alone */
  net?: boolean | null
}

export interface ExecOptions {
  timeoutMs?: number
  cwd?: string
  maxOutputChars?: number
}

export interface ExecResult {
  exitCode: number
  output: string
  truncated?: boolean
  timedOut?: boolean
  ms: number
}

export class MicrotermSession {
  readonly port: number
  readonly httpBase: string
  readonly ephemeral: boolean
  readonly packId: string
  readonly workaround: boolean
  wv: WebViewController | null = null
  serverJob: NodeJob | null = null
  onProgress?: (text: string) => void
  booted = false
  lastEvalError = ""
  lastUrl = ""
  private startPromise: Promise<void> | null = null
  private readyPromise: Promise<void> | null = null
  private startedWithDaemon = false
  private clockTimer: any = null
  private seq = 0
  private stopped = false
  private onPageHide?: () => void

  constructor(opts: SessionOptions = {}) {
    this.port = Number(opts.port || DEFAULT_PORT)
    this.httpBase = "http://127.0.0.1:" + this.port
    this.ephemeral = Boolean(opts.ephemeral)
    this.packId = String(opts.packId || DEFAULT_PACK)
    this.workaround = osNeedsTailCallWorkaround()
    this.onProgress = opts.onProgress
    this.onPageHide = opts.onPageHide
  }

  private ensureSandboxPage(): void {
    try {
      FileManager.createDirectorySync(SITE_ROOT, true)
      FileManager.writeAsStringSync(SITE_ROOT + "/sandbox.html", SANDBOX_HTML)
    } catch (_) {}
  }

  private async ensureServer(): Promise<void> {
    if (this.serverJob) return
    this.serverJob = await Node.start("server.mjs", { args: [String(this.port), SITE_ROOT] })
    let ready = false
    for (let i = 0; i < 80 && !ready; i++) {
      try { ready = (await fetch(this.httpBase + "/__ping")).ok } catch (_) {}
      if (!ready) await sleep(100)
    }
    if (!ready) throw new Error(t("errLocalServer"))
  }

  private createWebView(): WebViewController {
    // "none" lets the silent keep-alive audio element start without a user gesture
    // (the page usually lives in an offscreen window where no tap can happen).
    const wv = new WebViewController({
      ephemeral: this.ephemeral,
      mediaTypesRequiringUserActionForPlayback: "none",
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

  private buildVmUrl(bootScript?: string): string {
    const q = this.workaround ? "?mt_td=1" : ""
    const script = bootScript && bootScript.length > 0 ? bootScript : buildDaemonLoader()
    return this.httpBase + "/" + q + "#run=base64;" + textToB64(script)
  }

  start(opts: StartOptions = {}): Promise<void> {
    if (this.startPromise) return this.startPromise
    const p = this.doStart(opts)
    this.startPromise = p.catch((e) => {
      this.startPromise = null
      throw e
    })
    return this.startPromise
  }

  private async doStart(opts: StartOptions): Promise<void> {
    let step = "init"
    try {
    this.ensureSandboxPage()
    step = "ensureServer"
    await this.ensureServer()

    const needBootstrap = Boolean(opts.reinit) || !FileManager.existsSync(BOOTSTRAP_MARKER)
    const useProgressPage = Boolean(needBootstrap && opts.progressPage)
    step = "createWebView"
    const wv = this.createWebView()
    this.wv = wv
    step = "webui"
    try {
      await wv.addScriptMessageHandler("mtHide", () => {
        try { this.onPageHide?.() } catch (_) {}
        return "ok"
      })
    } catch (_) {}
    try {
      await wv.addUserScript({ source: WEBUI_SCRIPT, injectionTime: "documentEnd", forMainFrameOnly: true })
    } catch (_) {}
    // Silent audio loop: makes WebKit treat the page as audible so it holds a foreground
    // process assertion for the WebContent process while Scripting is in the background.
    try {
      await wv.addUserScript({ source: WEBUI_AUDIO_SCRIPT, injectionTime: "documentEnd", forMainFrameOnly: true })
    } catch (_) {}
    step = "setSettings"
    try { await wv.setSettings({ inactiveSchedulingPolicy: "none" }) } catch (_) {}

    if (opts.net !== undefined && opts.net !== null) {
      step = "cookie"
      if (!opts.net) {
        await wv.setCookie({
          name: "mt_net_disabled",
          value: "1",
          domain: "127.0.0.1",
          path: "/",
          isSecure: false,
          isHTTPOnly: false,
          isSessionOnly: false,
          expiresDate: new Date(Date.now() + 365 * 86400 * 1000),
        })
      } else {
        await wv.deleteCookie({ name: "mt_net_disabled", domain: "127.0.0.1" })
      }
    }

    if (useProgressPage && opts.onWebView) {
      step = "progressPage"
      await wv.loadURL(this.httpBase + "/sandbox.html")
      opts.onWebView(wv)
    }

    if (needBootstrap) {
      step = "bootstrap"
      const localPack = FileManager.existsSync(SITE_ROOT + "/packs/" + this.packId + "/manifest.json")
      const boot = await runBootstrap({
        siteRoot: SITE_ROOT,
        packId: this.packId,
        localPack,
        onProgress: (t: string) => {
          try { this.onProgress?.(t) } catch (_) {}
          if (useProgressPage) void this.updatePageProgress(t)
        },
      })
      if (!FileManager.existsSync(BOOTSTRAP_MARKER)) throw new Error(t("errBootstrapMarker"))
      this.onProgress?.("Site files: " + boot.files + " (" + boot.packBase + ")")
    }

    // Default: cold boot so the guest clock matches the device (the snapshot restores an
    // old clock, and the resume clock sync can't work without CAP_SYS_TIME). The guest
    // masks systemd-logind on first boot which cuts cold boot from ~60 s to ~15 s.
    const freshBoot = opts.allowResume !== true
    const prepNeeded = Boolean(opts.reset || opts.fresh || freshBoot || opts.clearPack || (opts.files && Object.keys(opts.files).length > 0))
    if (prepNeeded) {
      step = "prep"
      if (!useProgressPage) await wv.loadURL(this.httpBase + "/sandbox.html")
      if (opts.reset) await resetSandbox(wv)
      else if (opts.fresh || freshBoot) await deleteSnapshots(wv)
      if (opts.clearPack) await clearPackCache(wv)
      if (opts.files) await wsWriteMany(wv, opts.files)
    }

    const bootScript = opts.bootScript && opts.bootScript.length > 0
      ? opts.bootScript
      : (opts.installDaemon ? buildDaemonLoader() : "")
    this.startedWithDaemon = Boolean(opts.installDaemon && !opts.bootScript)
    if (opts.installDaemon && !opts.bootScript) {
      step = "writeDaemon"
      // Write the daemon script into the guest workspace from the host side
      // (guest heredocs are unreliable on this 9p mount).
      if (!useProgressPage && !prepNeeded) {
        await wv.loadURL(this.httpBase + "/sandbox.html")
      }
      await ensureDaemonScript(wv)
      // Best effort: a guest that still holds one of these open makes OPFS refuse
      // the rewrite; the boot does not depend on them being refreshed right now.
      try { await wsWriteText(wv, SANDBOX_DIR + "/issue.txt", ISSUE_TEXT) } catch (_) {}
      try { await wsWriteText(wv, SANDBOX_DIR + "/hosttime", buildHostTimeText()) } catch (_) {}
    }
    const url = bootScript.length > 0
      ? this.httpBase + "/" + (this.workaround ? "?mt_td=1" : "") + "#run=base64;" + textToB64(bootScript)
      : this.httpBase + "/" + (this.workaround ? "?mt_td=1" : "")
    step = "loadURL"
    const okLoad = await wv.loadURL(url)
    this.lastUrl = url
    if (!okLoad) throw new Error(t("errPageLoad"))
    if (!useProgressPage && opts.onWebView) opts.onWebView(wv)
    this.startClockTimer()
    } catch (e) {
      throw new Error("session start failed at [" + step + "]: " + String(e))
    }
  }

  /** Push the device time/timezone to the guest (daemon applies it to the clock + /etc/localtime). */
  private async writeHostTime(): Promise<void> {
    const wv = this.wv
    if (!wv) return
    try { await wsWriteText(wv, SANDBOX_DIR + "/hosttime", buildHostTimeText()) } catch (_) {}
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

  async waitBooted(timeoutMs: number): Promise<boolean> {
    if (!this.wv) return false
    if (this.booted) return true
    const started = Date.now()
    while (Date.now() - started < timeoutMs) {
      try {
        const raw = String(await this.wv.evaluateJavaScript(
          "return JSON.stringify({hasOverlay: !!document.querySelector('.terminal-loading-overlay'), title: document.title, ready: document.readyState})"
        ))
        this.lastEvalError = ""
        let st: any = null
        try { st = JSON.parse(raw) } catch (_) {}
        // The VM page is only really up once its document finished loading, it is not the
        // bridge/progress page, and the terminal loading overlay is gone.
        if (st && st.ready === "complete" && !st.hasOverlay && typeof st.title === "string" && st.title.length > 0 && st.title !== "Microterm Sandbox Bridge") {
          this.booted = true
          return true
        }
      } catch (e) {
        this.lastEvalError = String(e)
      }
      await sleep(900)
    }
    return false
  }

  private async pingDaemon(timeoutMs = 4000): Promise<boolean> {
    const wv = this.wv
    if (!wv || !this.booted) return false
    const id = "ping" + (++this.seq)
    try {
      await wsWriteText(wv, SANDBOX_DIR + "/inbox/" + id + ".cmd", "true\n")
    } catch (_) {
      return false
    }
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      await sleep(220)
      try {
        if ((await wsStat(wv, SANDBOX_DIR + "/out/" + id + ".rc")) === "file") {
          try { await wsDelete(wv, SANDBOX_DIR + "/out/" + id + ".rc") } catch (_) {}
          try { await wsDelete(wv, SANDBOX_DIR + "/out/" + id + ".out") } catch (_) {}
          try { await wsDelete(wv, SANDBOX_DIR + "/work/" + id + ".sh") } catch (_) {}
          return true
        }
      } catch (_) {}
    }
    try { await wsDelete(wv, SANDBOX_DIR + "/inbox/" + id + ".cmd") } catch (_) {}
    return false
  }

  private async ensureDaemon(): Promise<void> {
    if (await this.pingDaemon(2500)) return
    if (!this.booted) {
      const ok = await this.waitBooted(180000)
      if (!ok) throw new Error(t("errVmBootTimeout"))
    }
    // The VM may still be restoring/booting (login shell + #run loader + daemon
    // start): wait a bit before deciding the snapshot lacks the daemon.
    const daemonDeadline = Date.now() + 30000
    while (Date.now() < daemonDeadline) {
      if (await this.pingDaemon(3000)) return
      if (!this.booted) break
    }
    // Daemon is not running (snapshot from a boot without the loader, or it died).
    // Unload the VM page first so the old VM releases its OPFS sync handles, then
    // delete the snapshot so the next load is a cold boot that runs the #run loader.
    const wv = this.wv
    if (!wv) throw new Error(t("errNoWebView"))
    await wv.loadURL(this.httpBase + "/sandbox.html")
    await sleep(300)
    for (let attempt = 0; attempt < 10; attempt++) {
      try { await deleteSnapshots(wv) } catch (_) {}
      let left = 0
      try { left = await hasSnapshots(wv) } catch (_) { left = 1 }
      if (left === 0) break
      await sleep(400)
    }
    await ensureDaemonScript(wv)
    this.booted = false
    await wv.loadURL(this.buildVmUrl(buildDaemonLoader()))
    this.startedWithDaemon = true
    const ok = await this.waitBooted(180000)
    if (!ok) throw new Error(t("errVmBootTimeout"))
    for (let i = 0; i < 16; i++) {
      if (await this.pingDaemon(2000)) return
      await sleep(800)
    }
    throw new Error(t("errDaemonNoResponse"))
  }

  ensureReady(): Promise<void> {
    if (this.readyPromise) return this.readyPromise
    const p = (async () => {
      if (!this.startPromise) await this.start({ installDaemon: true })
      else await this.startPromise
      if (!this.booted) {
        const ok = await this.waitBooted(180000)
        if (!ok) throw new Error(t("errVmBootTimeout"))
      }
      await this.ensureDaemon()
      // await this.probeClockLag() // disabled while validating the request-time anchor
    })()
    this.readyPromise = p.catch((e) => {
      this.readyPromise = null
      throw e
    })
    return this.readyPromise
  }

  /** Ensure the VM page exists (no daemon / boot wait needed for OPFS file bridging). */
  private async ensurePage(): Promise<WebViewController> {
    if (!this.startPromise) await this.start({ installDaemon: true })
    else await this.startPromise
    if (!this.wv) throw new Error(t("errNoWebView"))
    return this.wv
  }

  /**
   * Measure guest-vs-host clock skew once per session (the site patch restores
   * the guest clock to the device time on snapshot resume). The snapshot state
   * is frozen a bit before its file is written (pause + serialize), so the
   * guest lands that much behind; accumulate the residual into
   * microterm-debug/clock-lag.txt for the next resume to compensate.
   */
  private clockLagProbed = false
  private async probeClockLag(): Promise<void> {
    if (this.clockLagProbed) return
    this.clockLagProbed = true
    try {
      const wv = this.wv
      if (!wv) return
      const id = "lag" + (++this.seq) + "_" + Date.now()
      await this.writeHostTime()
      await wsWriteText(wv, SANDBOX_DIR + "/inbox/" + id + ".cmd", "head -1 " + shellQuote(SANDBOX_DIR + "/hosttime") + "\ndate +%s\n")
      const deadline = Date.now() + 8000
      let done = false
      while (Date.now() < deadline) {
        await sleep(150)
        try { if ((await wsStat(wv, SANDBOX_DIR + "/out/" + id + ".rc")) === "file") { done = true; break } } catch (_) {}
      }
      if (!done) return
      let out = ""
      try { out = await wsReadText(wv, SANDBOX_DIR + "/out/" + id + ".out") } catch (_) {}
      try { await wsDelete(wv, SANDBOX_DIR + "/out/" + id + ".rc") } catch (_) {}
      try { await wsDelete(wv, SANDBOX_DIR + "/out/" + id + ".out") } catch (_) {}
      try { await wsDelete(wv, SANDBOX_DIR + "/work/" + id + ".sh") } catch (_) {}
      const nums = String(out).trim().split(/\s+/).map((x) => Number(x))
      if (nums.length < 2 || !Number.isFinite(nums[0]) || !Number.isFinite(nums[1])) return
      const skewSec = nums[0] - nums[1]
      if (Math.abs(skewSec) < 3) return
      const prev = Number(String(await metaReadText(wv, "clock-lag.txt")).trim()) || 0
      const nextMs = Math.max(0, Math.min(180000, prev + skewSec * 1000))
      await metaWriteText(wv, "clock-lag.txt", String(Math.round(nextMs)))
    } catch (_) {}
  }

  async exec(cmd: string, opts: ExecOptions = {}): Promise<ExecResult> {
    const t0 = Date.now()
    await this.ensureReady()
    const wv = this.wv as WebViewController
    const id = "c" + (++this.seq) + "_" + Date.now()
    const cwd = opts.cwd ? String(opts.cwd) : "/workspace"
    const script = "cd " + shellQuote(cwd) + " 2>/dev/null || cd /workspace 2>/dev/null || cd /\n" + String(cmd || "") + "\n"
    await this.writeHostTime()
    await wsWriteText(wv, SANDBOX_DIR + "/inbox/" + id + ".cmd", script)
    const timeoutMs = Math.max(1000, Number(opts.timeoutMs || 60000))
    const deadline = Date.now() + timeoutMs
    let done = false
    while (Date.now() < deadline) {
      await sleep(200)
      try {
        if ((await wsStat(wv, SANDBOX_DIR + "/out/" + id + ".rc")) === "file") { done = true; break }
      } catch (_) {}
    }
    if (!done) {
      try { await wsDelete(wv, SANDBOX_DIR + "/inbox/" + id + ".cmd") } catch (_) {}
      return { exitCode: -1, output: "", timedOut: true, ms: Date.now() - t0 }
    }
    let exitCode = 0
    try { exitCode = Number((await wsReadText(wv, SANDBOX_DIR + "/out/" + id + ".rc")).trim()) } catch (_) {}
    let output = ""
    try { output = await wsReadText(wv, SANDBOX_DIR + "/out/" + id + ".out") } catch (_) {}
    const maxChars = Number(opts.maxOutputChars || 12000)
    let truncated = false
    if (output.length > maxChars) {
      output = output.slice(0, maxChars)
      truncated = true
    }
    try { await wsDelete(wv, SANDBOX_DIR + "/out/" + id + ".out") } catch (_) {}
    try { await wsDelete(wv, SANDBOX_DIR + "/out/" + id + ".rc") } catch (_) {}
    try { await wsDelete(wv, SANDBOX_DIR + "/work/" + id + ".sh") } catch (_) {}
    return { exitCode, output, truncated, ms: Date.now() - t0 }
  }

  async writeFile(relPath: string, data: string, encoding: "text" | "base64" = "text"): Promise<number> {
    const wv = await this.ensurePage()
    const b64 = encoding === "base64" ? String(data || "") : textToB64(String(data || ""))
    await sandboxCall(wv, "write", { relPath, b64 })
    return b64.length
  }

  async readFile(relPath: string, opts: { encoding?: "text" | "base64"; maxChars?: number } = {}): Promise<{ data: string; truncated: boolean }> {
    const wv = await this.ensurePage()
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
    const entries = await wsList(wv, depthLimit)
    const prefix = String(indexPath || "").replace(/^\/+|\/+$/g, "")
    if (!prefix) return entries
    return entries.filter((e) => e.path === prefix || e.path.startsWith(prefix + "/"))
  }

  async remove(relPath: string): Promise<string> {
    const wv = await this.ensurePage()
    return await wsDelete(wv, relPath)
  }

  status(): Record<string, any> {
    return {
      port: this.port,
      booted: this.booted,
      started: Boolean(this.startPromise),
      daemon: this.startedWithDaemon,
      workaround: this.workaround,
      os: Device.systemVersion,
    }
  }

  async shutdown(): Promise<void> {
    if (this.stopped) return
    this.stopped = true
    this.stopClockTimer()
    try { await Promise.race([fetch(this.httpBase + "/__stop"), sleep(800)]) } catch (_) {}
    try { await Promise.race([this.serverJob?.stop() ?? Promise.resolve(), sleep(1500)]) } catch (_) {}
    await sleep(100)
    try { this.wv?.dispose() } catch (_) {}
    this.wv = null
  }
}

export function sleep(ms: number) {
  return new Promise<void>((r) => { setTimeout(() => r(), ms) })
}
