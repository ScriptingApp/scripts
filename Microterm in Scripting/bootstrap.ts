// First-run bootstrap for the Microterm Scripting sandbox.
// Runs in the Scripting JS runtime (uses global fetch + FileManager), downloads the
// official site assets into the local mirror, and applies compatibility patches.
// Pack images are NOT downloaded here: the patched app streams them from
// cdn.microterm.dev on first boot and caches them inside OPFS.

declare function fetch(input: string, init?: any): Promise<any>

const SITE_BASE = "https://microterm.dev"

export interface BootstrapResult {
  files: number
  patches: string[]
  packBase: string
  ms: number
}

export interface BootstrapOptions {
  siteRoot: string
  packId: string
  localPack: boolean
  onProgress?: (text: string) => void
}

function isTextPath(p: string): boolean {
  return /\.(html|js|mjs|css|json|txt|svg)$/i.test(p)
}

function isAllowedPath(p: string): boolean {
  if (p === "/" || p === "/index.html") return true
  if (p.startsWith("/assets/") || p.startsWith("/tinyarm/")) return true
  return ["/manifest.json", "/favicon.ico", "/favicon-16x16.png", "/favicon-32x32.png"].includes(p)
}

function normalizePath(p: string): string {
  const clean = String(p || "").split("?")[0].split("#")[0]
  if (!clean) return ""
  return clean.startsWith("/") ? clean : "/" + clean
}

function dirName(p: string): string {
  const i = p.lastIndexOf("/")
  return i <= 0 ? "/" : p.slice(0, i)
}

function collectRefs(text: string, filePath: string): string[] {
  const out: Record<string, boolean> = {}
  const dir = dirName(filePath)
  const absRe = /[(\\[{`"'](\/(?:assets|tinyarm)\/[A-Za-z0-9_@%+=,./~-]+)/g
  let m: any
  while ((m = absRe.exec(text))) {
    out[normalizePath(m[1])] = true
  }
  const relRe = /[(\\[{`"'](\.{1,2}\/[A-Za-z0-9_@%+=,./~-]+\.(?:js|mjs|wasm|json|gz|css|png|ttf|otf|woff2|svg))/g
  while ((m = relRe.exec(text))) {
    const joined = filePath === "/index.html"
      ? "/" + m[1].replace(/^\.\//, "")
      : (dir === "/" ? "/" + m[1] : dir + "/" + m[1])
    out[normalizePath(joined)] = true
  }
  if (/\.html$/i.test(filePath)) {
    const attrRe = /(?:src|href)=["'](\/[^"'#?]+)["']/g
    while ((m = attrRe.exec(text))) {
      const p = normalizePath(m[1])
      if (isAllowedPath(p)) out[p] = true
    }
  }
  const list: string[] = []
  for (const k of Object.keys(out)) {
    if (k && isAllowedPath(k)) list.push(k)
  }
  return list
}

function writeTextFile(file: string, text: string): void {
  FileManager.createDirectorySync(dirName(file), true)
  FileManager.writeAsStringSync(file, text)
}

async function downloadToFile(url: string, dest: string): Promise<number> {
  const res = await fetch(url, { headers: { "Accept-Encoding": "gzip" } })
  if (!res.ok) throw new Error("HTTP " + res.status + " for " + url)
  const buf = new Uint8Array(await res.arrayBuffer())
  FileManager.createDirectorySync(dirName(dest), true)
  FileManager.writeAsBytesSync(dest, buf)
  return buf.length
}

function patchFile(file: string, fn: (s: string) => string): boolean {
  if (!FileManager.existsSync(file)) return false
  const before = FileManager.readAsStringSync(file)
  const after = fn(before)
  if (after !== before) {
    FileManager.writeAsStringSync(file, after)
    return true
  }
  return false
}

function applyPatches(siteRoot: string, localPack: boolean): string[] {
  const applied: string[] = []
  const assetsDir = siteRoot + "/assets"
  let assetNames: string[] = []
  try { assetNames = FileManager.readDirectorySync(assetsDir) } catch (_) { assetNames = [] }
  for (const full of assetNames) {
    const name = full.split("/").pop() || full
    if (!/^main-.*\.js$/.test(name)) continue
    const file = assetsDir + "/" + name
    const changed = patchFile(file, (s) => {
      if (localPack && s.indexOf("`https://cdn.microterm.dev/packs`") >= 0) {
        s = s.replace("`https://cdn.microterm.dev/packs`", "`/packs`")
        applied.push("pack-base:" + name)
      }
      const anchor = "new Worker(`/tinyarm/microterm-worker.js`)"
      if (s.indexOf(anchor) >= 0) {
        s = s.replace(anchor, "new Worker(`/tinyarm/microterm-worker.js${/([?&])mt_td=1(&|$)/.test(location.search)?'?mt_td=1':''}`)")
        applied.push("worker-search:" + name)
      }
      return s
    })
    if (!changed) continue
  }

  patchFile(siteRoot + "/tinyarm/microterm-worker.js", (s) => {
    const importAnchor = "importScripts('./tinyarm-jit.js');"
    if (s.indexOf("__MT_SEARCH") < 0 && s.indexOf(importAnchor) >= 0) {
      s = s.replace(importAnchor, importAnchor +
        "\n\n// Scripting/WKWebView: forward page query (?mt_td=1) to CPU workers.\nconst __MT_SEARCH = (typeof self !== 'undefined' && self.location && self.location.search) || '';")
      applied.push("worker-search-flag")
    }
    const cpuAnchor = "new Worker('./microterm-cpu-worker.js')"
    if (s.indexOf(cpuAnchor) >= 0) {
      s = s.replace(cpuAnchor, "new Worker('./microterm-cpu-worker.js' + __MT_SEARCH)")
      applied.push("cpu-worker-search")
    }
    return s
  })

  patchFile(siteRoot + "/tinyarm/tinyarm-jit.js", (s) => {
    const capAnchor = "const CAP_SPIDERMONKEY = 1 << 8;"
    if (s.indexOf("__MT_TAIL_CALL_DISABLED") < 0 && s.indexOf(capAnchor) >= 0) {
      s = s.replace(capAnchor, capAnchor +
        "\n\n  // Scripting/WKWebView: ?mt_td=1 drops CAP_TAIL_CALL (WebKit bug 325447/330158, iOS 27.2.x).\n  const __MT_TAIL_CALL_DISABLED = /[?&]mt_td=1/.test((typeof location !== 'undefined' && location.search) || '');")
      applied.push("jit-tail-call-flag")
    }
    const bitsAnchor = "cachedFeatureBits = bits;\n    return bits;"
    if (s.indexOf(bitsAnchor) >= 0) {
      s = s.replace(bitsAnchor, "cachedFeatureBits = __MT_TAIL_CALL_DISABLED ? (bits & ~CAP_TAIL_CALL) : bits;\n    return cachedFeatureBits;")
      applied.push("jit-mask-tail-call")
    }
    return s
  })

  // Scripting sandbox: snapshot clock injection. tinyarm restores a snapshot with a
  // continuous guest clock (rebaseTimer), so the guest wall clock stays at the snapshot
  // time. Once the snapshot is restored we push the host MONOTONIC clock (which drives
  // the guest arch timer counter) forward by (device now - snapshot wall).
  patchFile(siteRoot + "/tinyarm/browser_wasi_shim/index.js", (s) => {
    const anchor = "              let t;\n              try {\n                t = BigInt(Math.round(1e6 * performance.now()));\n              } catch (e) {\n                t = 0n;\n              }\n              n.setBigUint64(r, t, !0);"
    if (s.indexOf("__MTCLK_ADD") < 0 && s.indexOf(anchor) >= 0) {
      s = s.replace(anchor, "              let t;\n              try {\n                t = BigInt(Math.round(1e6 * performance.now()));\n              } catch (e) {\n                t = 0n;\n              }\n              try { if (typeof self.__MTCLK_ADD === 'function' && t) t = self.__MTCLK_ADD(t); } catch (_) {}\n              n.setBigUint64(r, t, !0);")
      applied.push("clock-shim")
    }
    return s
  })

  const clockWorkerHunks: [string, string][] = [
    [
      "// Scripting/WKWebView: forward page query (?mt_td=1) to CPU workers.\nconst __MT_SEARCH = (typeof self !== 'undefined' && self.location && self.location.search) || '';\n\n// Fix WASI preview1 Filestat layout in browser_wasi_shim",
      "// Scripting/WKWebView: forward page query (?mt_td=1) to CPU workers.\nconst __MT_SEARCH = (typeof self !== 'undefined' && self.location && self.location.search) || '';\n\n// Scripting sandbox: snapshot clock injection (see bootstrap applyPatches).\nconst __MTCLK = {\n  bias: 0n,\n  wallMs: 0,\n  lagMs: 0,\n  applied: false,\n  sab: null,\n  pendingWall(ms, lagMs) {\n    this.wallMs = Number(ms) || 0;\n    this.lagMs = Number(lagMs) || 0;\n    this.applied = false;\n    this.bias = 0n;\n    if (this.sab) { try { Atomics.store(this.sab, 0, 0n); } catch (_) {} }\n  },\n  clk(t) { return this.bias === 0n ? t : t + this.bias; },\n  apply() {\n    if (this.applied || !this.wallMs) return;\n    this.applied = true;\n    const b = BigInt(Date.now()) * 1000000n - BigInt(Math.round(this.wallMs - this.lagMs)) * 1000000n;\n    this.bias = b;\n    if (this.sab) { try { Atomics.store(this.sab, 0, b); } catch (_) {} }\n    try { postDebug('info', 'clock-bias', {biasMs: Number(b / 1000000n), wallMs: this.wallMs, lagMs: this.lagMs}); } catch (_) {}\n  },\n};\nself.__MTCLK = __MTCLK;\nself.__MTCLK_ADD = function (t) { return __MTCLK.clk(t); };\n\n// Fix WASI preview1 Filestat layout in browser_wasi_shim",
    ],
    [
      "  return BigInt(Math.round(performance.now() * 1000000));\n}",
      "  return __MTCLK.clk(BigInt(Math.round(performance.now() * 1000000)));\n}",
    ],
    [
      "      this.handle.truncate(0);\n    }",
      "      this.handle.truncate(0);\n      try { self.__MT_SNAP_TRUNC_MS = Date.now(); } catch (_) {}\n    }",
    ],
    [
      "    Atomics.store(this.ctrl, 0, read);\n    return {ret: wasi.ERRNO_SUCCESS, data: out};\n  }\n\n  fd_read_ready() {",
      "    Atomics.store(this.ctrl, 0, read);\n    try {\n      let str = '';\n      for (let i = 0; i < out.length; i += 1) str += String.fromCharCode(out[i]);\n      this.__mtTail = ((this.__mtTail || '') + str).slice(-96);\n      if (this.__mtTail.indexOf('MTMUX1|S|') >= 0) {\n        self.__MT_SNAP_REQ_MS = Date.now();\n        this.__mtTail = '';\n      }\n    } catch (_) {}\n    return {ret: wasi.ERRNO_SUCCESS, data: out};\n  }\n\n  fd_read_ready() {",
    ],
    [
      "      snapshotBytes,\n      savedAt: Date.now(),\n    };",
      "      snapshotBytes,\n      savedAt: Date.now(),\n      savedWallMs: Number(self.__MT_SNAP_REQ_MS) || Number(self.__MT_SNAP_TRUNC_MS) || 0,\n    };\n    try { self.__MT_SNAP_REQ_MS = 0; } catch (_) {}",
    ],
    [
      "  const mailbox = new Int32Array(mailboxSab);\n  if (smpCount <= 1) {",
      "  const mailbox = new Int32Array(mailboxSab);\n  if (!__MTCLK.sab) __MTCLK.sab = new BigInt64Array(new SharedArrayBuffer(8));\n  if (smpCount <= 1) {",
    ],
    [
      "          bootTimeOriginMs: performance.timeOrigin,\n        });",
      "          bootTimeOriginMs: performance.timeOrigin,\n          clockSab: __MTCLK.sab ? __MTCLK.sab.buffer : null,\n        });",
    ],
    [
      "    const args = useSnapshot ? [...baseArgs, '-snapshot', '/snap/snapshot.bin'] : [...baseArgs];",
      "    let __mtLagMs = 0;\n    try {\n      const __mtRoot = await self.navigator.storage.getDirectory();\n      const __mtDir = await __mtRoot.getDirectoryHandle('microterm-debug');\n      const __mtFh = await __mtDir.getFileHandle('clock-lag.txt');\n      __mtLagMs = Number((await (await __mtFh.getFile()).text()).trim()) || 0;\n    } catch (_) {}\n    try { __MTCLK.pendingWall(useSnapshot && snapMeta ? (snapMeta.savedWallMs || snapMeta.savedAt || 0) : 0, __mtLagMs); } catch (_) {}\n    const args = useSnapshot ? [...baseArgs, '-snapshot', '/snap/snapshot.bin'] : [...baseArgs];",
    ],
    [
      "        tinyarm_wasm_spawn_cpu(cpuIndex, arg, stackTop) {\n          if (!mailbox || cpuIndex < 1 || cpuIndex >= smpCount) return -1;",
      "        tinyarm_wasm_spawn_cpu(cpuIndex, arg, stackTop) {\n          try { __MTCLK.apply(); } catch (_) {}\n          if (!mailbox || cpuIndex < 1 || cpuIndex >= smpCount) return -1;",
    ],
  ]
  patchFile(siteRoot + "/tinyarm/microterm-worker.js", (s) => {
    if (s.indexOf("const __MTCLK = {") >= 0) return s
    let out = s
    for (const [oldStr, newStr] of clockWorkerHunks) {
      if (out.indexOf(oldStr) < 0) return s
      out = out.replace(oldStr, newStr)
    }
    applied.push("clock-worker")
    return out
  })

  const clockCpuHunks: [string, string][] = [
    ["function makeMinimalWasi(memory, cpuIndex, postLog, bootTimeOriginMs) {", "let __mtClockBias = null;\n\nfunction makeMinimalWasi(memory, cpuIndex, postLog, bootTimeOriginMs) {"],
    [
      "    const alignedMs = Math.max(0, monoOffsetMs + performance.now());\n    return BigInt(Math.round(alignedMs * 1000000));",
      "    const alignedMs = Math.max(0, monoOffsetMs + performance.now());\n    const __ns = BigInt(Math.round(alignedMs * 1000000));\n    const __b = __mtClockBias ? __mtClockBias[0] : 0n;\n    return __b ? __ns + __b : __ns;",
    ],
    [
      "  const { module: wasmModule, memory, cpuIndex, mailboxSab, jitEnabled, jitStats, bootTimeOriginMs } = msg;",
      "  const { module: wasmModule, memory, cpuIndex, mailboxSab, jitEnabled, jitStats, bootTimeOriginMs } = msg;\n  __mtClockBias = msg.clockSab ? new BigInt64Array(msg.clockSab) : null;",
    ],
  ]
  patchFile(siteRoot + "/tinyarm/microterm-cpu-worker.js", (s) => {
    if (s.indexOf("__mtClockBias") >= 0) return s
    let out = s
    for (const [oldStr, newStr] of clockCpuHunks) {
      if (out.indexOf(oldStr) < 0) return s
      out = out.replace(oldStr, newStr)
    }
    applied.push("clock-cpu-worker")
    return out
  })

  return applied
}

export async function runBootstrap(opts: BootstrapOptions): Promise<BootstrapResult> {
  const startedAt = Date.now()
  const siteRoot = opts.siteRoot
  const progress = (t: string) => { try { opts.onProgress?.(t) } catch (_) {} }

  const seen: Record<string, boolean> = {}
  const queue: string[] = ["/"]
  let count = 0
  while (queue.length > 0) {
    const p = queue.shift() as string
    if (seen[p]) continue
    seen[p] = true
    const logical = p === "/" ? "/index.html" : p
    const dest = siteRoot + logical
    progress("Downloading site files (" + (count + 1) + ")\n" + logical)
    const size = await downloadToFile(SITE_BASE + p, dest)
    count += 1
    if (isTextPath(logical) && size < 4 * 1024 * 1024) {
      try {
        const text = FileManager.readAsStringSync(dest)
        for (const ref of collectRefs(text, logical)) {
          if (!seen[ref]) queue.push(ref)
        }
      } catch (_) {}
    }
  }

  progress("Patching site files...")
  const patches = applyPatches(siteRoot, opts.localPack)

  const packBase = opts.localPack ? "/packs" : "https://cdn.microterm.dev/packs"
  const marker = {
    schema: 1,
    site: SITE_BASE,
    packId: opts.packId,
    packBase,
    files: count,
    patches,
    ms: Date.now() - startedAt,
    completedAt: Date.now(),
  }
  writeTextFile(siteRoot + "/bootstrap.json", JSON.stringify(marker, null, 2))
  return { files: count, patches, packBase, ms: marker.ms }
}
