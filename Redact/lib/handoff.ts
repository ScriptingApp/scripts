import { Intent, Path, Script } from "scripting"
import { prepare, type PrepareConstraints, type PreparedImage } from "./ocr"

export const MAIN_APP_PREPARE_LIMITS: PrepareConstraints = {
  maxLongSidePx: 4096,
  maxPixels: 15_500_000,
}

export const SHARE_EXT_PREPARE_LIMITS: PrepareConstraints = {
  maxLongSidePx: 3600,
  maxPixels: 3_800_000,
}

// Share Extensions are capped around ~120 MB by iOS Jetsam; skip decoding extremely
// dense originals (>28 MP or >18 MB) in-extension and hand them off cleanly to Main App.
const SHARE_EXT_HANDOFF_PIXELS = 28_000_000
const SHARE_EXT_HANDOFF_BYTES = 18 * 1024 * 1024
const HANDOFF_FOLDER = "redact_handoff"
const HANDOFF_TTL_MS = 30 * 60 * 1000

interface ImageFileMeta {
  pixelWidth?: number
  pixelHeight?: number
  pixels: number
  fileSize: number
}

type ShareEntryResult =
  | { kind: "path"; path: string }
  | { kind: "prepared"; prepared: PreparedImage }
  | { kind: "handoff"; url: string; meta: ImageFileMeta }
  | { kind: "empty" }

function normalizeLocalPath(raw: string): string {
  const s = raw.trim()
  if (s.startsWith("file://")) {
    try {
      return decodeURIComponent(s.replace(/^file:\/\//, ""))
    } catch {
      return s.replace(/^file:\/\//, "")
    }
  }
  return s
}

function getHandoffDir(): string | null {
  try {
    const base = FileManager.appGroupDocumentsDirectory
    if (typeof base !== "string" || base.length === 0) return null
    return Path.join(base, HANDOFF_FOLDER)
  } catch {
    return null
  }
}

function sweepExpiredHandoffs(dir: string): void {
  try {
    if (!FileManager.existsSync(dir)) return
    const now = Date.now()
    for (const name of FileManager.readDirectorySync(dir)) {
      const full = Path.join(dir, name)
      try {
        const st = FileManager.statSync(full)
        const rawTime = Number(st.modificationDate) || 0
        const mtimeMs = rawTime > 0 && rawTime < 1e11 ? rawTime * 1000 : rawTime
        if (mtimeMs > 0 && now - mtimeMs > HANDOFF_TTL_MS) {
          FileManager.removeSync(full)
        }
      } catch {}
    }
  } catch {}
}

/**
 * Inspects container dimensions and file size without decoding full pixels into RAM.
 */
export async function probeImageFile(path: string): Promise<ImageFileMeta> {
  let fileSize = 0
  try {
    const st = await FileManager.stat(path)
    if (st != null && typeof st.size === "number") fileSize = st.size
  } catch {}

  let pixelWidth: number | undefined
  let pixelHeight: number | undefined
  if (typeof ImageIO !== "undefined" && typeof ImageIO.readMetadata === "function") {
    try {
      const meta = await ImageIO.readMetadata(path)
      if (typeof meta?.pixelWidth === "number" && meta.pixelWidth > 0) {
        pixelWidth = meta.pixelWidth
      }
      if (typeof meta?.pixelHeight === "number" && meta.pixelHeight > 0) {
        pixelHeight = meta.pixelHeight
      }
    } catch (e) {
      console.warn("ImageIO.readMetadata failed", e)
    }
  }

  const pixels =
    pixelWidth != null && pixelHeight != null ? pixelWidth * pixelHeight : 0
  return { pixelWidth, pixelHeight, pixels, fileSize }
}

export function isWithinShareBudget(prepared: PreparedImage): boolean {
  const maxAllowedPixels = (SHARE_EXT_PREPARE_LIMITS.maxPixels ?? 3_800_000) * 1.25
  return prepared.width * prepared.height <= maxAllowedPixels
}

/**
 * Decodes an image file and immediately normalizes/downsamples it within `constraints`
 * so the caller never holds a long-lived reference to the full-resolution UIImage.
 * If the file is not yet materialized locally (e.g. iCloud Photos on first share), requests download first.
 */
export async function loadPreparedFromPath(
  rawPath: string,
  constraints: PrepareConstraints,
  fileSizeHint = 0,
): Promise<PreparedImage | null> {
  const path = normalizeLocalPath(rawPath)
  if (path.length === 0) return null

  let raw = UIImage.fromFile(path)
  if (raw == null && typeof FileManager.downloadFileFromiCloud === "function") {
    try {
      const downloaded = await FileManager.downloadFileFromiCloud(path)
      if (downloaded) raw = UIImage.fromFile(path)
    } catch {}
  }
  if (raw == null && (fileSizeHint <= 0 || fileSizeHint <= SHARE_EXT_HANDOFF_BYTES)) {
    try {
      const data = Data.fromFile(path)
      if (data != null) raw = UIImage.fromData(data)
    } catch (e) {
      console.warn("Data.fromFile decode failed", e)
    }
  }
  if (raw == null) return null
  return prepare(raw, constraints)
}

/**
 * Copies the raw encoded image into the shared App Group container without decoding
 * and creates a `scripting://run_single/...` deep link for Main App resumption.
 */
export async function stageHandoffUrl(sourcePath: string): Promise<string | null> {
  const src = normalizeLocalPath(sourcePath)
  if (src.length === 0) return null
  const dir = getHandoffDir()
  if (dir == null) return null

  try {
    if (!FileManager.existsSync(dir)) {
      FileManager.createDirectorySync(dir, true)
    }
    sweepExpiredHandoffs(dir)

    const ext = Path.extname(src) || ".img"
    const destName = `handoff_${Date.now()}_${Math.random().toString(36).slice(2, 7)}${ext}`
    const destPath = Path.join(dir, destName)

    try {
      await FileManager.copyFile(src, destPath)
    } catch {
      const data = Data.fromFile(src)
      if (data == null) return null
      await FileManager.writeAsData(destPath, data)
    }

    return Script.createRunSingleURLScheme(Script.name, { handoffPath: destPath })
  } catch (e) {
    console.warn("stageHandoffUrl failed", e)
    return null
  }
}

export function cleanupHandoffFileIfOwned(rawPath: string): void {
  try {
    const dir = getHandoffDir()
    const path = normalizeLocalPath(rawPath)
    if (dir != null && path.startsWith(dir) && FileManager.existsSync(path)) {
      FileManager.removeSync(path)
    }
  } catch {}
}

export function formatHandoffSummary(meta: ImageFileMeta): string {
  const parts: string[] = []
  if (meta.pixelWidth != null && meta.pixelHeight != null) {
    parts.push(`${meta.pixelWidth} × ${meta.pixelHeight}`)
  }
  if (meta.fileSize > 0) {
    parts.push(`${(meta.fileSize / (1024 * 1024)).toFixed(1)} MB`)
  }
  return parts.join(" · ")
}

function extractSharedPath(): string | null {
  try {
    if (Intent?.imagePathsParameter && Intent.imagePathsParameter.length > 0) {
      return normalizeLocalPath(Intent.imagePathsParameter[0])
    }
    if (Intent?.fileURLsParameter && Intent.fileURLsParameter.length > 0) {
      return normalizeLocalPath(Intent.fileURLsParameter[0])
    }
    const extraFiles = (Intent as any)?.filesParameter
    if (Array.isArray(extraFiles) && extraFiles.length > 0 && typeof extraFiles[0] === "string") {
      return normalizeLocalPath(extraFiles[0])
    }
    const sc = (Intent as any)?.shortcutParameter
    if (sc != null && typeof sc.value === "string") {
      return normalizeLocalPath(sc.value)
    }
  } catch (e) {
    console.warn("extractSharedPath failed", e)
  }
  return null
}

/**
 * Fast non-decoding Share Extension entry check: skips decoding immediately when container
 * metadata exceeds safe memory limits, otherwise hands the file path straight to UI mount
 * so Share Sheet presents immediately before heavy decoding & Vision run.
 */
export async function resolveShareExtensionEntry(): Promise<ShareEntryResult> {
  const path = extractSharedPath()
  if (path != null && path.length > 0) {
    const meta = await probeImageFile(path)
    const exceedsHardBudget =
      meta.pixels > SHARE_EXT_HANDOFF_PIXELS || meta.fileSize > SHARE_EXT_HANDOFF_BYTES

    if (!exceedsHardBudget) {
      return { kind: "path", path }
    }
    const url = await stageHandoffUrl(path)
    if (url != null) {
      return { kind: "handoff", url, meta }
    }
    return { kind: "empty" }
  }

  try {
    if (Intent?.imagesParameter && Intent.imagesParameter.length > 0) {
      const prepared = prepare(Intent.imagesParameter[0], SHARE_EXT_PREPARE_LIMITS)
      return { kind: "prepared", prepared }
    }
  } catch (e) {
    console.warn("read fallback Intent.imagesParameter failed", e)
  }

  return { kind: "empty" }
}
