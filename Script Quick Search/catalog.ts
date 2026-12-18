import { Script } from "scripting"
import type { ScriptEntry, UsageMap } from "./matcher"
import { normalizeScriptColor, normalizeScriptIcon } from "./metadata"

const CATALOG_KEY = "scriptCatalog.v2"
const LEGACY_CATALOG_KEY = "scriptCatalog.v1"
const USAGE_KEY = "usage.v1"
const PANEL_POSITION_KEY = "panelPosition.v1"

export type PanelPosition = { x: number, y: number }

/** How long a cached script list is considered fresh before the next panel open refreshes it. */
export const CATALOG_TTL_MS = 5 * 60 * 1000

export type CatalogCache = {
  at: number
  entries: ScriptEntry[]
}

function validEntries(value: unknown): ScriptEntry[] | null {
  if (!Array.isArray(value)) return null
  const entries: ScriptEntry[] = []
  for (const item of value) {
    if (!item || typeof item !== "object") continue
    const name = (item as { name?: unknown }).name
    if (typeof name !== "string" || !name) continue
    const localized = (item as { localizedName?: unknown }).localizedName
    const icon = (item as { icon?: unknown }).icon
    const color = (item as { color?: unknown }).color
    const entry: ScriptEntry = {
      name,
      localizedName: typeof localized === "string" && localized ? localized : name,
    }
    if (typeof icon === "string" && icon) entry.icon = icon
    if (typeof color === "string" && color) entry.color = color
    entries.push(entry)
  }
  return entries
}

export function loadCatalog(): CatalogCache | null {
  try {
    const cached = Storage.get<CatalogCache>(CATALOG_KEY)
    if (!cached || typeof cached.at !== "number") return null
    const entries = validEntries(cached.entries)
    if (!entries) return null
    return { at: cached.at, entries }
  } catch (error) {
    console.warn("[脚本速搜] 读取脚本列表缓存失败", error)
    return null
  }
}

export function loadUsage(): UsageMap {
  try {
    const stored = Storage.get<UsageMap>(USAGE_KEY)
    if (!stored || typeof stored !== "object") return {}
    const usage: UsageMap = {}
    for (const [name, raw] of Object.entries(stored)) {
      if (!raw || typeof raw !== "object") continue
      const count = Number((raw as { count?: unknown }).count)
      const last = Number((raw as { last?: unknown }).last)
      if (!Number.isFinite(count) || !Number.isFinite(last)) continue
      usage[name] = { count: Math.max(0, count), last: Math.max(0, last) }
    }
    return usage
  } catch (error) {
    console.warn("[脚本速搜] 读取使用记录失败", error)
    return {}
  }
}

export function recordUsage(name: string): void {
  try {
    const usage = loadUsage()
    const previous = usage[name]
    usage[name] = { count: (previous?.count ?? 0) + 1, last: Date.now() }
    const pruned = Object.entries(usage)
      .sort((a, b) => b[1].last - a[1].last)
      .slice(0, 200)
    Storage.set(USAGE_KEY, Object.fromEntries(pruned))
  } catch (error) {
    console.warn("[脚本速搜] 保存使用记录失败", error)
  }
}

/** Clears the recent-usage history. The installed script list is not affected. */
export function clearUsage(): void {
  try {
    Storage.remove(USAGE_KEY)
  } catch (error) {
    console.warn("[脚本速搜] 清空最近使用失败", error)
  }
}

export function loadPanelPosition(): PanelPosition | null {
  try {
    const stored = Storage.get<PanelPosition>(PANEL_POSITION_KEY)
    if (!stored || typeof stored !== "object") return null
    const x = Number(stored.x)
    const y = Number(stored.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    return { x, y }
  } catch (error) {
    console.warn("[脚本速搜] 读取面板位置失败", error)
    return null
  }
}

export function savePanelPosition(position: PanelPosition): void {
  try {
    Storage.set(PANEL_POSITION_KEY, {
      x: Math.round(position.x),
      y: Math.round(position.y),
    })
  } catch (error) {
    console.warn("[脚本速搜] 保存面板位置失败", error)
  }
}

let fileAccess: Promise<boolean> | null = null

/** Asks once per run for the file permission needed to read other scripts' script.json. */
function ensureFileAccess(): Promise<boolean> {
  if (!fileAccess) {
    fileAccess = Script.requestAccess(["fileSystem"])
      .then(granted => granted.includes("fileSystem"))
      .catch(error => {
        console.warn("[脚本速搜] 请求文件读取权限失败", error)
        return false
      })
  }
  return fileAccess
}

function readScriptMetadata(name: string): { icon?: string, color?: string } | undefined {
  try {
    const path = FileManager.iCloudDocumentsDirectory + "scripts/" + name + "/script.json"
    if (!FileManager.existsSync(path)) return undefined
    const parsed = JSON.parse(FileManager.readAsStringSync(path))
    if (!parsed || typeof parsed !== "object") return undefined
    const icon = normalizeScriptIcon((parsed as { icon?: unknown }).icon)
    const color = normalizeScriptColor((parsed as { color?: unknown }).color)
    if (!icon && !color) return undefined
    return { icon, color }
  } catch {
    return undefined
  }
}

let activeRefresh: Promise<ScriptEntry[]> | null = null

/** The in-flight Script.list() refresh, if any, so the caller can wait for it to persist. */
export function pendingCatalogRefresh(): Promise<ScriptEntry[]> | null {
  return activeRefresh
}

/** Re-reads the installed script list and its visual metadata, then updates the cache. */
export function refreshCatalog(): Promise<ScriptEntry[]> {
  if (activeRefresh) return activeRefresh
  const current = Script.name
  const task = (async () => {
    const list = await Script.list()
    const canRead = await ensureFileAccess()
    const entries: ScriptEntry[] = []
    let metadataMisses = 0
    for (const item of list) {
      if (!item || typeof item.name !== "string" || !item.name) continue
      if (item.name === current) continue
      const localized = typeof item.localizedName === "string" && item.localizedName ? item.localizedName : item.name
      const entry: ScriptEntry = { name: item.name, localizedName: localized }
      if (canRead) {
        const meta = readScriptMetadata(item.name)
        if (meta) {
          if (meta.icon) entry.icon = meta.icon
          if (meta.color) entry.color = meta.color
        } else {
          metadataMisses++
        }
      }
      entries.push(entry)
    }
    if (canRead && metadataMisses > 0 && metadataMisses === entries.length) {
      console.warn("[脚本速搜] 已获得文件权限，但未能读取任何脚本的图标与颜色")
    }
    Storage.set(CATALOG_KEY, { at: Date.now(), entries })
    Storage.remove(LEGACY_CATALOG_KEY)
    return entries
  })()
  activeRefresh = task
  void task.then(
    () => { if (activeRefresh === task) activeRefresh = null },
    () => { if (activeRefresh === task) activeRefresh = null },
  )
  return task
}
