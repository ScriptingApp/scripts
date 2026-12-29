import {current} from './generation'
// Bridge between Scripting and the Microterm sandbox.
// All helpers require a WebViewController on the sandbox origin (http://127.0.0.1:<port>).
// The guest's /workspace is backed by the OPFS directory `microterm-workspace`.

export const SANDBOX_DIR = ".microterm-sbx"

const BRIDGE_JS = `
const top = await navigator.storage.getDirectory();
const root = generation && op !== 'clearPackCache' ? await top.getDirectoryHandle(generation) : top;
const WS = 'microterm-workspace';
function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToB64(buf) {
  let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < buf.length; i += CH) {
    bin += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
  }
  return btoa(bin);
}
function segs(rel) {
  return String(rel || '').split('/').filter(Boolean);
}
async function wsRoot(create) {
  return await root.getDirectoryHandle(WS, {create: !!create});
}
async function wsParent(rel, create) {
  const parts = segs(rel);
  let cur = await wsRoot(create);
  for (let i = 0; i < parts.length - 1; i++) {
    cur = await cur.getDirectoryHandle(parts[i], {create: !!create});
  }
  return {dir: cur, name: parts[parts.length - 1]};
}
async function rmEntry(parent, name) {
  try { await parent.removeEntry(name, {recursive: true}); return true } catch (e) { return false }
}
if (op === 'list') {
  let dir = null;
  try { dir = await wsRoot(false) } catch (e) {}
  if (!dir) return JSON.stringify({missing: true, entries: []});
  const entries = [];
  async function walk(d, prefix, depth) {
    const names = [];
    for await (const n of d.keys()) names.push(n);
    names.sort();
    for (const n of names) {
      let sub = null;
      try { sub = await d.getDirectoryHandle(n) } catch (e) {}
      if (sub) {
        entries.push({path: prefix + n, dir: true});
        if (depth > 0) { try { await walk(sub, prefix + n + '/', depth - 1) } catch (e) {} }
      } else {
        const e = {path: prefix + n, dir: false};
        try {
          const fh = await d.getFileHandle(n);
          const f = await fh.getFile();
          e.size = f.size;
          e.mtime = f.lastModified;
        } catch (_) {}
        entries.push(e);
      }
    }
  }
  await walk(dir, '', depthLimit);
  return JSON.stringify({missing: false, entries});
}
if (op === 'stat') {
  try {
    const {dir, name} = await wsParent(relPath, false);
    try { await dir.getFileHandle(name); return 'file' } catch (e) {}
    try { await dir.getDirectoryHandle(name); return 'dir' } catch (e) {}
  } catch (e) {}
  return 'missing';
}
if (op === 'probeReceipt' || op === 'forgetProbe') {
  const id=b64;
  if(!/^ping[0-9]{13}_[0-9]{1,12}_[a-z0-9]{1,8}$/.test(id))throw Error('Bad probe');
  try {
    const box=await (await wsRoot(false)).getDirectoryHandle(relPath);
    if(op==='forgetProbe'){
      for(const [folder,ext] of [['work','.sh'],['out','.out'],['out','.rc']]){
        try{await (await box.getDirectoryHandle(folder)).removeEntry(id+ext)}catch{}
      }
      return 'ok';
    }
    const file=async(folder,ext)=>{
      try{return await (await (await box.getDirectoryHandle(folder)).getFileHandle(id+ext)).getFile()}
      catch(e){if(e.name==='NotFoundError')return null;throw e}
    };
    const rc=await file('out','.rc');
    if(!rc)return await file('work','.sh')?'claimed':'inbox';
    if(rc.size<2)return 'receipt';
    if(rc.size>4||await rc.text()!=='0\\n')return 'invalid';
    const output=await file('out','.out'), expected='mt1:'+id;
    if(!output||output.size<expected.length)return 'receipt';
    return output.size===expected.length&&await output.text()===expected?'ack':'invalid';
  }catch(e){return 'bridge'}
}
if (op === 'watchLate') {
  // Acquire a separate lease before the RPC releases its normal command window.
  // No second exec, no guest-side mutation, and no callbacks into a stopped script.
  const id = b64;
  if (!/^c[1-9][0-9]{0,11}_[0-9]{13}$/.test(id)&&!/^ping[0-9]{13}_[0-9]{1,12}_[a-z0-9]{1,8}$/.test(id)) throw Error('Bad receipt id');
  const box = await (await wsRoot(false)).getDirectoryHandle(relPath);
  const file = async (folder, suffix) => {
    try {
      const d = await box.getDirectoryHandle(folder);
      return await (await d.getFileHandle(id + suffix)).getFile();
    } catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
  };
  window.__mtCmdCount = (window.__mtCmdCount || 0) + 1;
  window.__mtLateCount = (window.__mtLateCount || 0) + 1;
  let empty = 0, claimed = false, delay = 350;
  async function probe() {
    let finished = false;
    try {
      const rc = await file('out', '.rc');
      if (rc) {
        claimed = true;
        if (rc.size >= 2 && rc.size <= 4) {
          const text = await rc.text();
          finished = /^(0|[1-9][0-9]{0,2})\\n$/.test(text) && Number(text) <= 255;
        }
      } else if (!claimed) {
        claimed = !!(await file('work', '.sh') || await file('out', '.out'));
        if (!claimed && !await file('inbox', '.cmd')) finished = ++empty >= 5;
        else empty = 0;
      }
    } catch (_) { empty = 0; }
    if (!finished) {
      delay = Math.min(5000, delay + 350);
      setTimeout(probe, delay);
      return;
    }
    window.__mtCmdUntil = performance.now() + 1500;
    window.__mtCmdCount = Math.max(0, window.__mtCmdCount - 1);
    window.__mtLateCount = Math.max(0, window.__mtLateCount - 1);
  }
  setTimeout(probe, delay);
  return 'watching';
}
if (op === 'readExit' || op === 'readOutput') {
  const {dir, name} = await wsParent(relPath, false);
  const f = await (await dir.getFileHandle(name)).getFile();
  if (op === 'readExit') {
    if (f.size < 2 || f.size > 4) return '';
    const bytes = new Uint8Array(await f.arrayBuffer());
    return String.fromCharCode(...bytes);
  }
  const max = Math.min(1000000, Math.max(1, Math.floor(depthLimit)));
  const end = Math.min(f.size, max * 4 + 4);
  const text = await f.slice(0, end).text();
  let cut = Math.min(max, text.length);
  if (cut < text.length && (text.charCodeAt(cut - 1) & 0xfc00) === 0xd800) cut--;
  return JSON.stringify({ output: text.slice(0, cut), truncated: cut < text.length || end < f.size });
}
if (op === 'read') {
  const {dir, name} = await wsParent(relPath, false);
  const fh = await dir.getFileHandle(name);
  const f = await fh.getFile();
  const buf = new Uint8Array(await f.arrayBuffer());
  return bytesToB64(buf);
}
if (op === 'publishCommand') {
  const expired = () => deadlineAt > 0 && Date.now() >= deadlineAt;
  if (expired()) return 'expired';
  const {dir, name} = await wsParent(relPath, true);
  const bytes = b64ToBytes(b64);
  const staged = typeof globalThis.FileSystemFileHandle?.prototype?.move === 'function';
  const path = staged ? name + '.' + crypto.randomUUID() + '.pending' : name;
  if (expired()) return 'expired';
  const fh = await dir.getFileHandle(path, {create: true});
  let writer, moving = false;
  try {
    if (staged && expired()) return 'expired';
    writer = await fh.createWritable();
    await writer.write(bytes);
    await writer.close();
    writer = null;
    if (staged) {
      // The guest watches only *.cmd. Do not retry if a move is ambiguous.
      if (expired()) return 'expired';
      moving = true;
      await fh.move(dir, name);
    }
    return 'published';
  } finally {
    if (writer) try {await writer.abort()} catch (_) {}
    if (staged && !moving) try {await dir.removeEntry(path)} catch (_) {}
  }
}
if (op === 'write') {
  let __stage = 'start';
  let __w = null;
  try {
    __stage = 'wsParent';
    const {dir, name} = await wsParent(relPath, true);
    __stage = 'getFileHandle';
    const fh = await dir.getFileHandle(name, {create: true});
    __stage = 'createWritable';
    __w = await fh.createWritable();
    __stage = 'write';
    await __w.write(b64ToBytes(b64));
    __stage = 'close';
    await __w.close();
    __w = null;
    return 'ok';
  } catch (e) {
    if (__w) {
      try { await __w.abort() } catch (_) {}
      try { await __w.close() } catch (_) {}
    }
    throw new Error('write[' + __stage + '] ' + ((e && e.name) || 'err') + ': ' + ((e && e.message) || String(e)));
  }
}
if (op === 'writeMany') {
  if (Array.isArray(files)) {
    for (const item of files) {
      const {dir, name} = await wsParent(item.path, true);
      const fh = await dir.getFileHandle(name, {create: true});
      const w = await fh.createWritable();
      await w.write(b64ToBytes(item.b64));
      await w.close();
    }
  }
  return 'ok';
}
if (op === 'rm') {
  try {
    const {dir, name} = await wsParent(relPath, false);
    await dir.removeEntry(name, {recursive: true});
    return 'ok';
  } catch (e) {
    return 'missing';
  }
}
if (op === 'deleteSnapshots') {
  let snaps = null;
  if(!/^(native|opfs)(-ws[1-9][0-9]{0,15})?$/.test(b64))throw Error('Snapshot scope');
  try { snaps = await root.getDirectoryHandle(b64.replace(/^native/,'microterm-native-snapshots').replace(/^opfs/,'microterm-snapshots')) } catch (e) {if(e.name!=='NotFoundError')throw e}
  if (!snaps) return 'none';
  const names = [];
  for await (const n of snaps.keys()) if(n===relPath)names.push(n);
  let removed = 0;
  for (const n of names) { if (await rmEntry(snaps, n)) removed++ }
  return 'removed:' + removed;
}
if (op === 'hasSnapshots') {
  let snaps = null;
  if(!/^(native|opfs)(-ws[1-9][0-9]{0,15})?$/.test(b64))throw Error('Snapshot scope');
  try { snaps = await root.getDirectoryHandle(b64.replace(/^native/,'microterm-native-snapshots').replace(/^opfs/,'microterm-snapshots')) } catch (e) {if(e.name!=='NotFoundError')throw e}
  if (!snaps) return '0';
  let count = 0;
  for await (const packName of snaps.keys()) {
    if(packName!==relPath)continue;
    let pd = null;
    try { pd = await snaps.getDirectoryHandle(packName) } catch (e) {}
    if (!pd) continue;
    for await (const f of pd.keys()) {
      if (f === 'snapshot.bin' || f === 'snapshot.json') count += 1;
    }
  }
  return String(count);
}
if (op === 'reset') throw Error('Global reset disabled for shared workspace');
if (op === 'clearPackCache') {
  if(!['alpine-arm64-ios','debian-arm64-ios'].includes(relPath))throw Error('Bad cache scope');
  let cache;
  try{cache=await root.getDirectoryHandle('microterm-pack-cache')}catch{return 'none'}
  const keys=[];for await(const k of cache.keys())if(k.startsWith(relPath+'-'))keys.push(k);
  for(const k of keys)await rmEntry(cache,k);return 'ok';
}
if (op === 'storage') {
  let est = null;
  try {
    const e = await navigator.storage.estimate();
    est = {usageMiB: Math.round((e.usage || 0) / 1048576), quotaMiB: Math.round((e.quota || 0) / 1048576)};
  } catch (e) {}
  let dirs = [];
  try {
    for await (const n of root.keys()) dirs.push(n);
  } catch (e) {}
  return JSON.stringify({est, dirs});
}
if (op === 'metaWrite') {
  const d = await root.getDirectoryHandle('microterm-debug', {create: true});
  const fh = await d.getFileHandle(String(relPath || 'meta.txt'), {create: true});
  const w = await fh.createWritable();
  await w.write(b64ToBytes(b64));
  await w.close();
  return 'ok';
}
if (op === 'metaRead') {
  try {
    const d = await root.getDirectoryHandle('microterm-debug');
    const fh = await d.getFileHandle(String(relPath || 'meta.txt'));
    const f = await fh.getFile();
    return bytesToB64(new Uint8Array(await f.arrayBuffer()));
  } catch (e) { return ''; }
}
return 'unknown-op';
`

export interface BridgeFile {
  path: string
  b64: string
}

export interface SandboxCallArgs {
  deadlineAt?: number
  relPath?: string
  b64?: string
  files?: BridgeFile[]
  depthLimit?: number
}

export async function sandboxCall(wv: WebViewController, op: string, args: SandboxCallArgs = {}): Promise<string> {
  return String(await wv.callAsyncJavaScript(BRIDGE_JS, {
    generation:current(),
    op,
    relPath: args.relPath || "",
    deadlineAt: args.deadlineAt || 0,
    b64: args.b64 || "",
    files: (args.files || null) as any,
    depthLimit: typeof args.depthLimit === "number" ? args.depthLimit : 2,
  }))
}

export async function wsList(wv: WebViewController, depthLimit = 2): Promise<{ path: string; dir: boolean; size?: number; mtime?: number }[]> {
  const json = await sandboxCall(wv, "list", { depthLimit })
  const parsed = JSON.parse(json)
  return parsed.entries || []
}

export async function wsStat(wv: WebViewController, relPath: string): Promise<"file" | "dir" | "missing"> {
  return (await sandboxCall(wv, "stat", { relPath })) as any
}

export async function wsReadB64(wv: WebViewController, relPath: string): Promise<string> {
  return await sandboxCall(wv, "read", { relPath })
}

export function textToB64(text: string): string {
  const TE = (globalThis as any).TextEncoder
  const bytes: Uint8Array = new TE().encode(text)
  let bin = ""
  const CH = 0x8000
  for (let i = 0; i < bytes.length; i += CH) {
    bin += String.fromCharCode.apply(null as any, Array.from(bytes.subarray(i, i + CH) as any) as any)
  }
  return (globalThis as any).btoa(bin)
}

export function b64ToText(b64: string): string {
  const bin = (globalThis as any).atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const TD = (globalThis as any).TextDecoder
  return new TD().decode(bytes)
}

export function b64ToBytes(b64: string): Uint8Array {
  const bin = (globalThis as any).atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function bytesToB64(bytes: Uint8Array): string {
  let bin = ""
  const CH = 0x8000
  for (let i = 0; i < bytes.length; i += CH) {
    bin += String.fromCharCode.apply(null as any, Array.from(bytes.subarray(i, i + CH) as any) as any)
  }
  return (globalThis as any).btoa(bin)
}

export async function wsReadText(wv: WebViewController, relPath: string): Promise<string> {
  return b64ToText(await wsReadB64(wv, relPath))
}

export async function wsWriteText(wv: WebViewController, relPath: string, text: string): Promise<void> {
  await sandboxCall(wv, "write", { relPath, b64: textToB64(text) })
}

export async function wsWriteMany(wv: WebViewController, files: Record<string, string>): Promise<void> {
  const list: BridgeFile[] = Object.keys(files).map((p) => ({ path: p, b64: textToB64(String(files[p])) }))
  await sandboxCall(wv, "writeMany", { files: list })
}

export async function wsDelete(wv: WebViewController, relPath: string): Promise<string> {
  return await sandboxCall(wv, "rm", { relPath })
}

export async function metaWriteText(wv: WebViewController, name: string, text: string): Promise<void> {
  await sandboxCall(wv, "metaWrite", { relPath: name, b64: textToB64(text) })
}

export async function metaReadText(wv: WebViewController, name: string): Promise<string> {
  const b64 = await sandboxCall(wv, "metaRead", { relPath: name })
  return b64 ? b64ToText(b64) : ""
}

export async function deleteSnapshots(wv: WebViewController, pack="debian-arm64-ios",native=false,revision=0): Promise<string> {
  return await sandboxCall(wv, "deleteSnapshots",{relPath:pack,b64:(native?'native':'opfs')+(revision?'-ws'+revision:'')})
}

export async function hasSnapshots(wv: WebViewController, pack="debian-arm64-ios",native=false,revision=0): Promise<number> {
  const n = Number(await sandboxCall(wv, "hasSnapshots",{relPath:pack,b64:(native?'native':'opfs')+(revision?'-ws'+revision:'')}))
  return Number.isFinite(n) ? n : 0
}

export async function resetSandbox(wv: WebViewController): Promise<string> {
  return await sandboxCall(wv, "reset")
}

export async function clearPackCache(wv: WebViewController,pack:string): Promise<string> {
  return await sandboxCall(wv, "clearPackCache",{relPath:pack})
}

/**
 * Wrap a user shell script so the launcher can detect completion and read the exit code.
 * The wrapper writes `<runId>.rc` and `<runId>.done` into /workspace/.microterm-sbx.
 */
export function buildBootScript(userScript: string, runId: string,box=SANDBOX_DIR): string {
  const body = String(userScript || "").replace(/^#![^\n]*\r?\n?/, "")
  return [
    "#!/bin/sh",
    "set +e",
    "(",
    body,
    ")",
    "__sbx_rc=$?",
    "mkdir -p /workspace/" + box + " 2>/dev/null || true",
    "printf '%s\\n' \"$__sbx_rc\" > /workspace/" + box + "/" + runId + ".rc 2>/dev/null || true",
    "printf 'done\\n' > /workspace/" + box + "/" + runId + ".done 2>/dev/null || true",
    "",
  ].join("\n")
}
