import { fetch } from "scripting"
import { localize, type Lang } from "./i18n"

type Trust = "official" | "community" | "unverified"

type RegistryIcon = {
  image?: string
  symbol?: string
  color?: string
}

type RegistryPackage = {
  url?: string
  sha256?: string
  size?: number
}

type RegistryAuthor = {
  name?: string
  github?: string
  url?: string
  email?: string
}

type AccessChanges = {
  permissionsAdded?: string[]
  permissionsRemoved?: string[]
  capabilitiesAdded?: string[]
  capabilitiesRemoved?: string[]
  authorChanged?: boolean
}

export type RegistryEntry = {
  id?: string
  originalSlug?: string
  status?: "ok" | "unavailable"
  installMethod?: "release" | "directory" | "unknown"
  downloadUrl?: string
  packageSize?: number
  packageSha256?: string
  releaseTag?: string
  releasePublishedAt?: string
  releaseNotes?: string
  downloadCount?: number
  peakDownloadCount?: number
  totalDownloadCount?: number
  downloadCount7d?: number
  downloadCount30d?: number
  downloadTrackedSince?: string
  sourceSize?: number
  fileCount?: number
  versionSource?: "declared" | "fallback"
  previousVersion?: string
  versionUpdatedAt?: string
  updatedAtSource?: "commit" | "observed"
  metadataUpdatedAt?: string
  changeDetectedAt?: string
  changeType?: "new" | "major" | "minor" | "patch" | "version" | "rollback" | "content" | "metadata"
  changes?: AccessChanges
  accessChanges?: AccessChanges
  accessChangedAt?: string
  installChangedAt?: string
  commitSha?: string
  lastCommitSha?: string
  lastCommitMessage?: string
  lastCommitUrl?: string
  platforms?: string[]
  languages?: string[]
  dependencies?: string[]
  minScriptingVersion?: string
  minOSVersion?: string
  readmeUrl?: string
  changelogUrl?: string
  changelog?: string
  repoId?: number
  ownerAvatarUrl?: string
  repoForks?: number
  repoTopics?: string[]
  repoDescription?: string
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

type RegistryDiscover = {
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

const REGISTRY_URLS = [
  "https://raw.githubusercontent.com/ScriptingApp/scripts/registry/registry.json",
  "https://github.com/ScriptingApp/scripts/releases/latest/download/registry.json",
]

function normalizeTrust(value: unknown): Trust {
  if (value === "official" || value === "community" || value === "unverified") {
    return value
  }
  return "unverified"
}

function normalizeRegistry(input: unknown): Registry {
  if (!input || typeof input !== "object") {
    throw new Error("Invalid registry payload")
  }
  const raw = input as Record<string, unknown>
  if (raw.schemaVersion != null && raw.schemaVersion !== 1) {
    throw new Error("Unsupported registry version")
  }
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
    for (const field of [
      "capabilities",
      "permissions",
      "languages",
      "platforms",
      "dependencies",
      "tags",
    ] as const) {
      const values = entry[field]
      if (values != null)
        entry[field] = Array.isArray(values)
          ? [...new Set(values.filter((v) => typeof v === "string" && v.trim()).map((v) => v.trim()))]
          : []
    }
    if (entry.icon) {
      const { image, symbol, color } = entry.icon
      entry.icon = {
        image: typeof image === "string" ? image.trim() : undefined,
        symbol: typeof symbol === "string" ? symbol.trim() : undefined,
        color: typeof color === "string" ? color.trim() : undefined,
      }
    }
    scripts.push(entry)
  }
  const registry: Registry = {
    schemaVersion: typeof raw.schemaVersion === "number" ? raw.schemaVersion : undefined,
    version: typeof raw.version === "number" ? raw.version : undefined,
    generatedAt: typeof raw.generatedAt === "string" ? raw.generatedAt : undefined,
    officialUpdatedAt: typeof raw.officialUpdatedAt === "string" ? raw.officialUpdatedAt : undefined,
    name: typeof raw.name === "string" ? raw.name : undefined,
    homepage: typeof raw.homepage === "string" ? raw.homepage : undefined,
    discover: raw.discover && typeof raw.discover === "object" ? (raw.discover as RegistryDiscover) : undefined,
    scripts,
  }
  return registry
}

export async function fetchRegistry(): Promise<Registry> {
  let lastError: unknown = null
  for (const url of REGISTRY_URLS) {
    try {
      const response = await fetch(url, {
        timeout: 8,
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
