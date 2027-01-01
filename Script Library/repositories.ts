import type { RegistryEntry } from "./registry"
import { isGitee, repository } from "./releases"

export type CommunityRepo = {
  key: string
  owner: string
  name: string
  url: string
  profileUrl: string
  avatar?: string
  description?: string
  stars?: number
  forks?: number
  updated?: string
  added?: string
  entries: RegistryEntry[]
}

export const repoOrders = ["mostStars", "mostScripts", "recent", "newest", "mostForks", "byName"] as const
export type RepoOrder = (typeof repoOrders)[number]
export const repoFilters = ["multipleScripts", "withStars", "withRelease", "hasDocs", "widgets"] as const
export type RepoFilter = (typeof repoFilters)[number]

function count(value?: number) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

export function isRepositoryAvatar(url: string) {
  return /^https:\/\/(?:avatars\d*\.githubusercontent\.com\/|foruda\.gitee\.com\/avatar\/)/i.test(url)
}

// A repository's owner and each script's credited author can be different.
export function groupRepositories(entries: RegistryEntry[]) {
  const byKey = new Map<string, CommunityRepo>()
  let scripts = 0
  for (const entry of entries) {
    if (entry.trust === "official") continue
    const path = repository(entry)
    if (!path) continue
    const [owner, name] = path.split("/")
    const host = isGitee(entry) ? "gitee.com" : "github.com"
    const key = host + "/" + (count(entry.repoId) || path.toLowerCase())
    let repo = byKey.get(key)
    if (!repo) {
      repo = {
        key,
        owner,
        name,
        url: "https://" + host + "/" + path,
        profileUrl: "https://" + host + "/" + owner,
        entries: [],
      }
      byKey.set(key, repo)
    }
    repo.entries.push(entry)
    scripts++
    repo.stars ??= count(entry.repoStars)
    repo.forks ??= count(entry.repoForks)
    if (typeof entry.repoDescription === "string") repo.description ||= entry.repoDescription.trim()
    const url = entry.ownerAvatarUrl
    if (!repo.avatar && typeof url === "string" && isRepositoryAvatar(url)) {
      repo.avatar = host === "gitee.com" ? url : url + (url.includes("?") ? "&" : "?") + "s=160"
    }
    // Registry dates are UTC. Approximate first listing by the earliest retained script.
    if (entry.addedAt && (!repo.added || entry.addedAt < repo.added)) repo.added = entry.addedAt
    if (entry.updatedAt && (!repo.updated || entry.updatedAt > repo.updated)) repo.updated = entry.updatedAt
  }
  const all = Array.from(byKey.values()).sort(comparators.mostStars)
  const featured: CommunityRepo[] = []
  const owners = new Set<string>()
  for (const repo of all) {
    const user = repo.profileUrl.toLowerCase()
    if (!owners.has(user) && featured.length < 4) featured.push(repo)
    owners.add(user)
  }
  return { all, byKey, featured, owners: owners.size, scripts }
}
export type Directory = ReturnType<typeof groupRepositories>

const comparators: Record<RepoOrder, (a: CommunityRepo, b: CommunityRepo) => number> = {
  mostStars: (a, b) => (b.stars ?? -1) - (a.stars ?? -1) || a.key.localeCompare(b.key),
  mostScripts: (a, b) => b.entries.length - a.entries.length,
  mostForks: (a, b) => (b.forks ?? -1) - (a.forks ?? -1),
  recent: (a, b) => (b.updated || "").localeCompare(a.updated || ""),
  newest: (a, b) => (b.added || "").localeCompare(a.added || ""),
  byName: (a, b) =>
    a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.owner.localeCompare(b.owner),
}

const tests: Record<RepoFilter, (repo: CommunityRepo) => boolean> = {
  multipleScripts: (r) => r.entries.length > 1,
  withStars: (r) => !!r.stars,
  withRelease: (r) => r.entries.some((e) => e.installMethod === "release"),
  hasDocs: (r) => r.entries.some((e) => !!e.readmeUrl),
  widgets: (r) => r.entries.some((e) => e.capabilities?.includes("widget")),
}

const searchText = new WeakMap<CommunityRepo, string>()
function matches(repo: CommunityRepo, q: string) {
  let text = searchText.get(repo)
  if (!text) {
    const parts = [repo.owner + "/" + repo.name, repo.description || ""]
    for (const e of repo.entries) parts.push(e.name, e.slug, ...Object.values(e.localizedNames || {}))
    text = parts.join(" ").toLocaleLowerCase()
    searchText.set(repo, text)
  }
  return text.includes(q)
}

export function selectRepositories(
  all: CommunityRepo[],
  query: string,
  order: RepoOrder,
  filters: RepoFilter[],
) {
  const q = query.trim().toLocaleLowerCase()
  if (!q && !filters.length && order === "mostStars") return all
  const rows = all.filter((r) => filters.every((f) => tests[f](r)) && (!q || matches(r, q)))
  return order === "mostStars" ? rows : rows.sort(comparators[order])
}
