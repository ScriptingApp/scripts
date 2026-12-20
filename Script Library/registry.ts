import { fetch, Script } from "scripting"
import { localize, type Lang } from "./i18n"

export type Trust = "official" | "community" | "unverified"

export type RegistryIcon = {
  symbol?: string
  color?: string
}

export type RegistryPackage = {
  url?: string
  sha256?: string
  size?: number
}

export type RegistryAuthor = {
  name?: string
  github?: string
  url?: string
  email?: string
}

export type RegistryEntry = {
  slug: string
  name: string
  localizedNames?: Record<string, string>
  summary?: Record<string, string> | string
  icon?: RegistryIcon
  author?: RegistryAuthor
  contributors?: RegistryAuthor[]
  version?: string
  path?: string
  package?: RegistryPackage
  capabilities?: string[]
  permissions?: string[]
  tags?: string[]
  license?: string
  trust?: Trust
  reviewedAt?: string
  addedAt?: string
  updatedAt?: string
  sourceUrl?: string
  repo?: string
  ref?: string
  sha256?: string
  repoStars?: number
  repoPushedAt?: string
}

export type RegistryDiscover = {
  topic?: string
  generatedAt?: string
  count?: number
}

export type Registry = {
  schemaVersion?: number
  version?: number
  generatedAt?: string
  officialUpdatedAt?: string
  name?: string
  homepage?: string
  discover?: RegistryDiscover
  scripts: RegistryEntry[]
}

export type RegistryCache = {
  fetchedAt: number
  registry: Registry
}

export const REGISTRY_URLS = [
  "https://raw.githubusercontent.com/ScriptingApp/scripts/registry/registry.json",
  "https://github.com/ScriptingApp/scripts/releases/latest/download/registry.json",
]

const CACHE_KEY = "script-library.registry.cache.v1"

function isHttpUrl(value: unknown): value is string {
  return typeof value === "string" && /^https?:\/\//i.test(value)
}

function normalizeTrust(value: unknown): Trust {
  if (value === "official" || value === "community" || value === "unverified") {
    return value
  }
  return "unverified"
}

export function normalizeRegistry(input: unknown): Registry {
  if (!input || typeof input !== "object") {
    throw new Error("Invalid registry payload")
  }
  const raw = input as Record<string, unknown>
  const list: unknown[] = Array.isArray(raw.scripts) ? raw.scripts : []
  const scripts: RegistryEntry[] = []
  for (let i = 0; i < list.length; i++) {
    const item = list[i]
    if (!item || typeof item !== "object") continue
    const source = item as Record<string, unknown>
    const slug = typeof source.slug === "string" ? source.slug.trim() : ""
    const name = typeof source.name === "string" ? source.name.trim() : ""
    if (!slug || !name) continue
    const entry = source as RegistryEntry
    entry.slug = slug
    entry.name = name
    entry.trust = normalizeTrust(source.trust)
    scripts.push(entry)
  }
  const registry: Registry = {
    schemaVersion: typeof raw.schemaVersion === "number" ? raw.schemaVersion : undefined,
    version: typeof raw.version === "number" ? raw.version : undefined,
    generatedAt: typeof raw.generatedAt === "string" ? raw.generatedAt : undefined,
    officialUpdatedAt:
      typeof raw.officialUpdatedAt === "string" ? raw.officialUpdatedAt : undefined,
    name: typeof raw.name === "string" ? raw.name : undefined,
    homepage: typeof raw.homepage === "string" ? raw.homepage : undefined,
    discover:
      raw.discover && typeof raw.discover === "object"
        ? (raw.discover as RegistryDiscover)
        : undefined,
    scripts,
  }
  return registry
}

export async function fetchRegistry(): Promise<Registry> {
  let lastError: unknown = null
  for (let i = 0; i < REGISTRY_URLS.length; i++) {
    const url = REGISTRY_URLS[i]
    try {
      const response = await fetch(url, {
        headers: {
          Accept: "application/json",
          "Cache-Control": "no-cache",
        },
      })
      if (!response.ok) {
        throw new Error("HTTP " + String(response.status))
      }
      const payload = await response.json()
      const registry = normalizeRegistry(payload)
      if (registry.scripts.length === 0) {
        throw new Error("Registry contains no scripts")
      }
      return registry
    } catch (error) {
      lastError = error
    }
  }
  if (lastError instanceof Error) throw lastError
  throw new Error(String(lastError || "Failed to load registry"))
}

export function readCache(): RegistryCache | null {
  try {
    const cached = Storage.get<RegistryCache>(CACHE_KEY)
    if (!cached || typeof cached !== "object") return null
    if (!cached.registry || !Array.isArray(cached.registry.scripts)) return null
    if (typeof cached.fetchedAt !== "number") return null
    return cached
  } catch (error) {
    return null
  }
}

export function writeCache(registry: Registry, fetchedAt: number): void {
  try {
    Storage.set(CACHE_KEY, { fetchedAt, registry })
  } catch (error) {
    console.error("Failed to cache registry:", error)
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

export function displayName(entry: RegistryEntry, lang: Lang): string {
  return localize(entry.localizedNames, lang) || entry.name || entry.slug
}

export function displaySummary(entry: RegistryEntry, lang: Lang): string {
  return localize(entry.summary, lang)
}

export function iconSymbol(entry: RegistryEntry): string {
  return entry.icon && entry.icon.symbol ? entry.icon.symbol : "doc.text.fill"
}

export function iconColor(entry: RegistryEntry): string {
  return entry.icon && entry.icon.color ? entry.icon.color : "systemIndigo"
}

export function installResourceUrl(entry: RegistryEntry): string | null {
  if (entry.package && isHttpUrl(entry.package.url)) return entry.package.url
  if (isHttpUrl(entry.sourceUrl)) return entry.sourceUrl
  if (typeof entry.repo === "string" && entry.repo) {
    const repo = entry.repo.replace(/^\/+|\/+$/g, "")
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return null
    const ref = encodeURIComponent(entry.ref || "main")
    const segments = String(entry.path || "")
      .split("/")
      .filter(function (part) {
        return part.length > 0
      })
      .map(function (part) {
        return encodeURIComponent(part)
      })
    if (segments.length > 0) {
      return "https://github.com/" + repo + "/tree/" + ref + "/" + segments.join("/")
    }
    return "https://github.com/" + repo
  }
  return null
}

export function installScheme(entry: RegistryEntry): string | null {
  const resource = installResourceUrl(entry)
  if (!resource) return null
  return Script.createImportScriptsURLScheme([resource])
}
