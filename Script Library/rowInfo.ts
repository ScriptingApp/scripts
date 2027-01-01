import { downloadMetric, type Order } from "./catalog"
import { formatDateTime, formatSize, t, trustTone, type Lang } from "./i18n"
import { capabilityInfo } from "./labels"
import { displayName, displaySummary, type RegistryEntry } from "./registry"

function description(e: RegistryEntry, lang: Lang, title: string) {
  const summary = displaySummary(e, lang).replace(/\s+/g, " ").trim()
  const names = [title, e.name, e.slug].map((s) => s.trim().toLowerCase())
  if (summary && !names.includes(summary.toLowerCase())) return summary

  // Some registries repeat the script name when the author supplied no description.
  const labels = (e.capabilities || []).map((id) => capabilityInfo(id, lang).label)
  const seen = new Set([...names, ...(e.capabilities || []), ...labels.map((s) => s.toLowerCase())])
  for (const tag of e.tags || []) {
    if (!seen.has(tag.toLowerCase())) labels.push(tag)
    seen.add(tag.toLowerCase())
  }
  if (labels.length) return labels.slice(0, 4).join(" · ")
  const size = formatSize(e.sourceSize)
  return [e.repo, size && t("sourceSize") + " " + size].filter(Boolean).join(" · ")
}

function downloads(e: RegistryEntry, order: Order) {
  // A missing period is not zero and must not be replaced with a lifetime count.
  const ranked = downloadMetric(e, order)
  const value = ranked === undefined ? (e.totalDownloadCount ?? e.peakDownloadCount ?? e.downloadCount) : ranked
  if (value == null) return
  const count = value.toLocaleString()
  if (order === "weekly" || order === "monthly") {
    const week = order === "weekly"
    return {
      text: t(week ? "rowWeek" : "rowMonth") + " +" + count,
      label: t(week ? "lastWeek" : "lastMonth") + " " + count,
    }
  }
  const total = order === "totalDownloads" || (ranked === undefined && e.totalDownloadCount != null)
  const peak = order !== "currentDownloads" && e.peakDownloadCount != null
  return {
    text: t(total ? "rowTotal" : peak ? "featuredPeak" : "featuredCurrent") + " " + count,
    label: t(total ? "totalDownloads" : peak ? "downloads" : "currentDownloads") + " " + count,
  }
}

function activityDate(e: RegistryEntry, order: Order) {
  const added = order === "newest"
  const version = order === "versionUpdates"
  const stamp = added ? e.addedAt : version ? e.versionUpdatedAt : e.updatedAt
  const date = formatDateTime(stamp).slice(0, 10)
  if (date === "—") return ""
  return t(added ? "rowAdded" : version ? "rowVersion" : "rowUpdated") + " " + date
}

function methodLabel(e: RegistryEntry) {
  if (e.status === "unavailable") return t("unavailable")
  if (e.installMethod === "release") return "Release"
  if (e.installMethod === "directory") return t("installDirectory")
  return e.package?.url ? t("installPackage") : ""
}

function versionLabel(e: RegistryEntry, order: Order) {
  if (!e.version || e.versionSource === "fallback") return ""
  if (order === "versionUpdates" && e.previousVersion) return e.previousVersion + " → " + e.version
  return /^\d/.test(e.version) ? "v" + e.version : e.version
}

function buildInfo(e: RegistryEntry, lang: Lang, order: Order) {
  const name = displayName(e, lang)
  const author = e.author?.name || e.author?.github || ""
  const trust = t(trustTone(e.trust || "").labelKey)
  const summary = description(e, lang, name)
  const version = versionLabel(e, order)
  const unavailable = e.status === "unavailable"
  const method = methodLabel(e)
  const date = activityDate(e, order)
  const count = downloads(e, order)
  const stars = e.repoStars?.toLocaleString()
  const label = [
    name,
    trust,
    author,
    version,
    method,
    summary,
    count?.label,
    stars && t("stars") + " " + stars,
    date,
  ]
    .filter(Boolean)
    .join(" · ")
  return { name, author, trust, summary, version, method, unavailable, count, stars, date, label }
}

const cache = new WeakMap<RegistryEntry, { lang: Lang; order: Order; info: ReturnType<typeof buildInfo> }>()

export function rowInfo(entry: RegistryEntry, lang: Lang, order: Order) {
  const cached = cache.get(entry)
  if (cached?.lang === lang && cached.order === order) return cached.info
  const info = buildInfo(entry, lang, order)
  cache.set(entry, { lang, order, info })
  return info
}
