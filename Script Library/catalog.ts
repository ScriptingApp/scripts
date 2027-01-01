import type { RegistryEntry } from "./registry"

const orders = ["recent", "newest", "versionUpdates", "weekly", "monthly",
  "downloads", "totalDownloads", "currentDownloads", "stars", "defaultOrder"] as const
export const filters = [
  "installRelease", "installDirectory", "chinese", "widgets", "ios", "ipad", "mac",
  "unknownPlatform", "hasDocs", "accessUpdates", "unread",
] as const
export type Order = typeof orders[number]
export type Filter = typeof filters[number]
export type Options = { order: Order; filters: Filter[] }
export type Seen = Record<string, string>

export function entryKey(e: RegistryEntry) {
  return e.registryOrigin?.key || e.id || (e.repo || "official") + ":" + e.slug
}

export function revision(e: RegistryEntry) {
  return [e.version, e.sha256 || e.updatedAt, e.accessChangedAt].join("|")
}

export function changedSinceVisit(e: RegistryEntry, seen: Seen) {
  const prior = seen[entryKey(e)]
  return !!prior && prior !== revision(e)
}

function matches(e: RegistryEntry, f: Filter, seen: Seen): boolean {
  switch (f) {
    case "installRelease": return e.installMethod === "release" || !!e.package?.url
    case "installDirectory": return e.installMethod === "directory"
    case "chinese": return [...(e.languages || []), ...Object.keys(e.localizedNames || {}),
      ...Object.keys(typeof e.summary === "object" ? e.summary : {})].some(k => /^zh($|[-_])/i.test(k))
    case "widgets": return !!e.capabilities?.includes("widget")
    case "ios": return !!e.platforms?.some(p => /^(ios|iphone)$/i.test(p))
    case "ipad": return !!e.platforms?.some(p => /^(ipados|ipad)$/i.test(p))
    case "mac": return !!e.platforms?.some(p => /^(macos|mac)$/i.test(p))
    case "unknownPlatform": return !e.platforms?.length
    case "hasDocs": return !!e.readmeUrl
    case "accessUpdates": return !!e.accessChangedAt
    case "unread": return changedSinceVisit(e, seen)
  }
}

const downloadReaders: Partial<Record<Order, (entry: RegistryEntry) => number | undefined>> = {
  weekly: e => e.downloadCount7d,
  monthly: e => e.downloadCount30d,
  downloads: e => e.peakDownloadCount,
  totalDownloads: e => e.totalDownloadCount,
  currentDownloads: e => e.downloadCount,
}

export function availableOrders(entries: RegistryEntry[]) {
  return orders.filter(order => {
    const read = downloadReaders[order]
    return !read || entries.some(entry => read(entry) != null)
  })
}

export function downloadMetric(e: RegistryEntry, order: Order) {
  const read = downloadReaders[order]
  if (!read) return undefined
  // An older entry can supply a current count for the peak ranking only.
  return read(e) ?? (order === "downloads" ? e.downloadCount ?? null : null)
}

function rank(e: RegistryEntry, order: Order) {
  switch (order) {
    case "recent": return Date.parse(e.updatedAt || "") || 0
    case "newest": return Date.parse(e.addedAt || "") || 0
    case "versionUpdates": return Date.parse(e.versionUpdatedAt || "") || 0
    case "stars": return e.repoStars ?? -1
    case "defaultOrder": return 0
    default: return downloadMetric(e, order) ?? -1
  }
}

export function select(entries: RegistryEntry[], options: Options, seen: Seen = {}) {
  return entries.filter(e => options.filters.every(f => matches(e, f, seen)))
    .map(e => ({ e, score: rank(e, options.order) }))
    .sort((a, b) => b.score - a.score)
    .map(item => item.e)
}

export function toggleFilter(active: Filter[], next: Filter): Filter[] {
  if (active.includes(next)) return active.filter(f => f !== next)
  const group = [["installRelease", "installDirectory"], ["ios", "mac", "ipad", "unknownPlatform"]]
    .find(g => g.includes(next))
  return [...active.filter(f => !group?.includes(f)), next]
}
