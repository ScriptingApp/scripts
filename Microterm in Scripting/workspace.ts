import {directory} from './generation'
// Two-way sync between the sandbox /workspace (OPFS, inside the host WebView) and a
// local mirror directory that Scripting's DirectoryBrowserView can browse, preview,
// edit, import into and delete from.

import { DATA_ROOT, MicrotermSession } from "./session"
import { b64ToBytes, bytesToB64 } from "./sandbox"

export const WORKSPACE_MIRROR_DIR = () => directory(DATA_ROOT) + "/workspace-mirror"
const MANIFEST_PATH = () => directory(DATA_ROOT) + "/workspace-mirror-manifest.json"
// DirectoryBrowserView / ScriptSession payload safety cap for a single file.
const MAX_FILE_B64 = 24 * 1024 * 1024

interface ManifestEntry { size: number; mtime: number }
type Manifest = Record<string, ManifestEntry>

export interface PullResult { files: number; bytes: number; skipped: number }
export interface PushResult { uploaded: number; deleted: number }

function isHiddenPath(rel: string): boolean {
  const top = String(rel || "").split("/")[0]
  return top.startsWith(".")
}

function readManifest(): Manifest {
  try {
    if (FileManager.existsSync(MANIFEST_PATH())) {
      const parsed = JSON.parse(FileManager.readAsStringSync(MANIFEST_PATH()))
      if (parsed && typeof parsed === "object") return parsed as Manifest
    }
  } catch (_) {}
  return {}
}

function writeManifest(m: Manifest): void {
  try {
    FileManager.createDirectorySync(DATA_ROOT, true)
    FileManager.writeAsStringSync(MANIFEST_PATH(), JSON.stringify(m))
  } catch (_) {}
}

function ensureParentDir(filePath: string): void {
  const i = filePath.lastIndexOf("/")
  if (i > 0) {
    try { FileManager.createDirectorySync(filePath.slice(0, i), true) } catch (_) {}
  }
}

interface LocalEntry { path: string; size: number; mtime: number }

function listLocalFiles(dir: string, prefix = ""): LocalEntry[] {
  const out: LocalEntry[] = []
  let names: string[] = []
  names = FileManager.readDirectorySync(dir)
  for (const raw of names) {
    const name = raw.split("/").pop() || raw
    if (!name || name === ".DS_Store") continue
    const full = dir + "/" + name
    const rel = prefix ? prefix + "/" + name : name
    try {
      if (FileManager.isDirectorySync(full)) {
        out.push(...listLocalFiles(full, rel))
      } else if (FileManager.isFileSync(full)) {
        const st = FileManager.statSync(full)
        out.push({ path: rel, size: Number(st.size) || 0, mtime: Number(st.modificationDate) || 0 })
      }
      else throw Error('Workspace entry unavailable')
    } catch (error) { throw error }
  }
  return out
}

/** OPFS /workspace -> local mirror directory (before showing DirectoryBrowserView). */
export async function pullWorkspaceToMirror(session: MicrotermSession): Promise<PullResult> {
  const entries = await session.list("", 99)
  const remote = entries.filter((e) => !e.dir && !isHiddenPath(e.path))
  FileManager.createDirectorySync(WORKSPACE_MIRROR_DIR(), true)

  const remoteSet: Record<string, boolean> = {}
  for (const f of remote) remoteSet[f.path] = true
  for (const lf of listLocalFiles(WORKSPACE_MIRROR_DIR())) {
    if (!remoteSet[lf.path]) {
      try { FileManager.removeSync(WORKSPACE_MIRROR_DIR() + "/" + lf.path) } catch (_) {}
    }
  }

  const manifest: Manifest = {}
  let bytes = 0
  let files = 0
  let skipped = 0
  for (const f of remote) {
    let data = ""
    try {
      const r = await session.readFile(f.path, { encoding: "base64", maxChars: MAX_FILE_B64 })
      if (r.truncated) { skipped += 1; continue }
      data = r.data
    } catch (_) {
      skipped += 1
      continue
    }
    const dest = WORKSPACE_MIRROR_DIR() + "/" + f.path
    ensureParentDir(dest)
    try {
      FileManager.writeAsBytesSync(dest, b64ToBytes(data))
    } catch (_) {
      skipped += 1
      continue
    }
    bytes += data.length
    files += 1
    try {
      const st = FileManager.statSync(dest)
      manifest[f.path] = { size: Number(st.size) || 0, mtime: Number(st.modificationDate) || 0 }
    } catch (_) {}
  }
  writeManifest(manifest)
  return { files, bytes, skipped }
}

/** Local mirror directory -> OPFS /workspace (after the user edits/imports/deletes in the browser). */
export async function pushMirrorToWorkspace(session: MicrotermSession): Promise<PushResult> {
  const manifest = readManifest()
  const local = listLocalFiles(WORKSPACE_MIRROR_DIR())
  const localSet: Record<string, boolean> = {}
  for (const lf of local) localSet[lf.path] = true

  let uploaded = 0,failed=false
  for (const lf of local) {
    const prev = manifest[lf.path]
    if (prev && prev.size === lf.size && prev.mtime === lf.mtime) continue
    try {
      const bytes = FileManager.readAsBytesSync(WORKSPACE_MIRROR_DIR() + "/" + lf.path)
      await session.writeFile(lf.path, bytesToB64(bytes), "base64")
      uploaded += 1
      manifest[lf.path] = { size: lf.size, mtime: lf.mtime }
    } catch (_) { failed=true }
  }
  if(failed)throw Error('Workspace upload incomplete')

  let deleted = 0
  for (const p of Object.keys(manifest)) {
    if (!localSet[p]) {
      await session.remove(p)
      delete manifest[p]
      deleted += 1
    }
  }
  writeManifest(manifest)
  return { uploaded, deleted }
}
