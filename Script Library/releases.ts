import type { RequestInit, Response } from "scripting"
import type { RegistryEntry } from "./registry"

type Request = (url: string, init: RequestInit) => Promise<Response>
type Release = { published: string; assets: Map<string, string | null> }

type InstallMethod = "checking" | "release" | "directory" | "package"

// Undefined while resolving, null when the entry has no install resource.
export function installMethod(resource: string | null | undefined): InstallMethod | undefined {
  if (resource === undefined) return "checking"
  if (!resource) return undefined
  if (/^https?:\/\/github\.com\/[^/]+\/[^/]+\/releases\/(?:latest\/download|download\/[^/]+)\//i.test(resource)) {
    return "release"
  }
  if (/^https?:\/\/github\.com\/[^/]+\/[^/]+\/tree\//i.test(resource)) return "directory"
  return /\.(scripting|zip)(?:[?#]|$)/i.test(resource) ? "package" : "directory"
}

function isHttpUrl(value: unknown): value is string {
  return typeof value === "string" && /^https?:\/\//i.test(value)
}

function sourceDirectoryUrl(entry: RegistryEntry): string | null {
  if (isHttpUrl(entry.sourceUrl)) return entry.sourceUrl
  const repo = repository(entry)
  if (!repo) return null
  const root = "https://github.com/" + repo
  const ref = encodeURIComponent(entry.ref || "main")
  const segments = String(entry.path || "")
    .split("/")
    .filter((part) => part && part !== ".")
  if (segments.includes("..")) return null
  return segments.length ? root + "/tree/" + ref + "/" + segments.map(encodeURIComponent).join("/") : root
}

// Cache the pending promise too. Opening another script from the same repository
// shouldn't issue another API request or reuse the first script's chosen file.
function cachedLookup<T>(load: (key: string) => Promise<T | null>) {
  const cache = new Map<string, { expires: number; result: Promise<T | null> }>()
  return (key: string) => {
    const existing = cache.get(key)
    if (existing && existing.expires > Date.now()) return existing.result
    if (existing) cache.delete(key)
    if (cache.size >= 64) cache.delete(cache.keys().next().value!)
    const item = { expires: Date.now() + 600_000, result: load(key).catch(() => null) }
    cache.set(key, item)
    void item.result.then((value) => {
      if (value === null) item.expires = Date.now() + 60_000
    })
    return item.result
  }
}

export function isGitee(entry: RegistryEntry) {
  return /^https:\/\/gitee\.com\//i.test(entry.sourceUrl || "")
}

export function repository(entry: RegistryEntry): string | null {
  const source =
    typeof entry.sourceUrl === "string"
      ? entry.sourceUrl.match(/^https:\/\/(?:github|gitee)\.com\/([^/]+\/[^/?#]+)(?:\/|$)/i)?.[1]
      : undefined
  const repo = (typeof entry.repo === "string" ? entry.repo : source || "").replace(/^\/+|\/+$/g, "")
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || repo.split("/").some((part) => /^\.+$/.test(part))) return null
  if (source && source.toLowerCase() !== repo.toLowerCase()) return null
  return repo
}

function normalizeName(value: string) {
  return value.toLowerCase().replace(/[ _-]+/g, "-")
}

function readReleases(repo: string, data: unknown): Release[] | null {
  if (!Array.isArray(data)) return null
  const prefix = "https://github.com/" + repo.toLowerCase() + "/releases/download/"
  const releases: Release[] = []
  for (const release of data) {
    if (!release || release.draft || release.prerelease || !Array.isArray(release.assets)) continue
    const assets = new Map<string, string | null>()
    for (const asset of release.assets) {
      const url = asset?.browser_download_url
      const name = asset?.name
      if (typeof name !== "string" || !/\.(scripting|zip)$/i.test(name)) continue
      if (asset.state !== "uploaded" || asset.size === 0) continue
      if (typeof url !== "string" || !url.toLowerCase().startsWith(prefix)) continue
      const path = url.slice(prefix.length)
      if (!/^[^/?#\\]+\/[^/?#\\]+$/.test(path)) continue
      try {
        const [tag, filename] = path.split("/").map(decodeURIComponent)
        if (/^\.{1,2}$/.test(tag) || /[/\\]/.test(tag) || filename !== name || /[/\\]/.test(name)) continue
      } catch {
        continue
      }
      // Two distinct filenames can normalize to the same script. Never guess.
      const key = normalizeName(name)
      assets.set(key, assets.has(key) ? null : url)
    }
    if (assets.size) releases.push({ published: String(release.published_at || ""), assets })
  }
  return releases.sort((a, b) => b.published.localeCompare(a.published))
}

function scriptNames(entry: RegistryEntry): string[] {
  const folder = entry.path?.split("/").filter(Boolean).pop()
  return [
    ...new Set(
      [folder, entry.originalSlug || entry.slug, entry.name].filter(
        (name): name is string => !!name && name !== "." && name !== ".." && !/[/\\]/.test(name),
      ),
    ),
  ]
}

function matchAsset(releases: Release[], names: string[], version?: string): string | null {
  const stems = new Set<string>()
  for (const name of names) {
    const stem = normalizeName(name)
    stems.add(stem)
    if (version) {
      const number = normalizeName(version).replace(/^v/, "")
      stems.add(stem + "-" + number)
      stems.add(stem + "-v" + number)
    }
  }
  for (const { assets } of releases) {
    for (const extension of [".scripting", ".zip"]) {
      for (const stem of stems) {
        const match = assets.get(stem + extension)
        if (match !== undefined) return match
      }
    }
  }
  return null
}

export function createInstallResolver(request: Request) {
  const releases = cachedLookup(async (repo) => {
    const response = await request("https://api.github.com/repos/" + repo + "/releases?per_page=20", {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "Scripting-Script-Library" },
      timeout: 4,
    })
    if (!response.ok) return null
    return readReleases(repo, await response.json())
  })

  const available = cachedLookup(async (url) => {
    const response = await request(url, { method: "HEAD", timeout: 3 })
    if (response.status === 404 || response.status === 410) return false
    if (!response.ok || response.headers.get("content-type")?.includes("text/html")) return null
    return response.headers.get("content-length") !== "0"
  })

  async function findPackage(entry: RegistryEntry): Promise<string | null> {
    if (entry.installMethod === "directory") return null
    // A same-named GitHub repository is not a release source for a Gitee project.
    if (isGitee(entry)) return isHttpUrl(entry.package?.url) ? entry.package.url : null
    if (entry.downloadUrl || (entry.repo && entry.installMethod === "release")) {
      const repo = repository(entry)
      const url = entry.downloadUrl
      if (!repo || typeof url !== "string") return null
      const releases = readReleases(repo, [{
        assets: [{ name: decodeURIComponent(url.split("/").pop()!), browser_download_url: url,
                   state: "uploaded", size: entry.packageSize }],
      }])
      const match = releases && matchAsset(releases, scriptNames(entry), entry.version)
      if (!match || (await available(match)) === false) return null
      return match
    }
    const indexed = entry.package?.url
    if (isHttpUrl(indexed)) {
      // Keep the registry's authoritative URL on transient network errors.
      if (!/^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\//i.test(indexed)) return indexed
      if ((await available(indexed)) !== false) return indexed
      return null
    }

    const repo = repository(entry)
    if (!repo) return null
    const names = scriptNames(entry)
    if (!names.length) return null
    const published = await releases(repo)
    if (published) return matchAsset(published, names, entry.version)

    // API unreachable or rate limited. Only use a direct URL after GitHub
    // confirms a file exists, never the temporary signed redirect destination.
    const base = "https://github.com/" + repo + "/releases/latest/download/"
    const url = base + encodeURIComponent(names[0])
    const scripting = await available(url + ".scripting")
    if (scripting) return url + ".scripting"
    if (scripting === false && (await available(url + ".zip"))) return url + ".zip"
    return null
  }

  return async (entry: RegistryEntry) => {
    if (entry.status === "unavailable") return null
    const url = await findPackage(entry).catch(() => null)
    return url ?? sourceDirectoryUrl(entry)
  }
}
