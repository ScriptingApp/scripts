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
  registryOrigin?: { name: string; generatedAt?: string; key: string }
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

export const upstream = "https://raw.githubusercontent.com/ScriptingApp/scripts/registry/registry.json"
const REGISTRY_URLS = [
  upstream,
  "https://github.com/ScriptingApp/scripts/releases/latest/download/registry.json",
]

function normalizeTrust(value: unknown): Trust {
  if (value === "official" || value === "community" || value === "unverified") {
    return value
  }
  return "unverified"
}

export function registryURL(input: string) {
  const url = input.trim()
  if (url.length > 4096 || /[\\\s\u0000-\u001f\u007f#]/.test(url)) return null
  const match = /^https:\/\/([a-z0-9.-]+)(?::(\d{1,5}))?([/?].*)?$/i.exec(url)
  if (!match || !match[1].split(".").every((part) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(part)))
    return null
  const port = match[2] == null ? undefined : Number(match[2])
  if (port !== undefined && (!port || port > 65535)) return null
  const host = match[1].toLowerCase() + (port && port !== 443 ? ":" + port : "")
  const path = match[3] || "/"
  const result = "https://" + host + (path.startsWith("?") ? "/" : "") + path
  return REGISTRY_URLS.includes(result) ? upstream : result
}

const numericFields = [
  "repoStars",
  "repoForks",
  "repoId",
  "fileCount",
  "sourceSize",
  "packageSize",
  "totalDownloadCount",
  "peakDownloadCount",
  "downloadCount",
  "downloadCount7d",
  "downloadCount30d",
] as const
const textFields = [
  "id",
  "originalSlug",
  "repo",
  "path",
  "ref",
  "version",
  "previousVersion",
  "sourceUrl",
  "downloadUrl",
  "readmeUrl",
  "changelogUrl",
  "changelog",
  "releaseNotes",
  "releaseTag",
  "license",
  "minOSVersion",
  "minScriptingVersion",
  "lastCommitMessage",
  "lastCommitUrl",
  "lastCommitSha",
  "commitSha",
  "packageSha256",
  "sha256",
  "updatedAt",
  "addedAt",
  "versionUpdatedAt",
  "changeDetectedAt",
  "accessChangedAt",
  "metadataUpdatedAt",
  "installChangedAt",
  "releasePublishedAt",
  "downloadTrackedSince",
] as const

function stringMap(value: unknown) {
  return (
    value != null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value).every((v) => v == null || typeof v === "string")
  )
}

// Reject malformed fields before a third-party feed can break rendering for other sources.
function validCustomEntry(entry: RegistryEntry) {
  if (entry.localizedNames != null && !stringMap(entry.localizedNames)) return false
  if (entry.summary === null) delete entry.summary
  if (entry.summary != null && typeof entry.summary !== "string" && !stringMap(entry.summary)) return false
  if (entry.author != null && !stringMap(entry.author)) return false
  if (
    entry.package != null &&
    (typeof entry.package.url !== "string" ||
      (entry.package.size != null && !Number.isFinite(entry.package.size)) ||
      (entry.package.sha256 != null && typeof entry.package.sha256 !== "string"))
  )
    return false
  const changes = entry.accessChanges
  if (changes) {
    for (const list of [
      changes.permissionsAdded,
      changes.permissionsRemoved,
      changes.capabilitiesAdded,
      changes.capabilitiesRemoved,
    ]) {
      if (list != null && (!Array.isArray(list) || list.some((v) => typeof v !== "string"))) return false
    }
  }
  for (const key of numericFields) {
    if (entry[key] != null && !Number.isFinite(entry[key])) return false
  }
  for (const key of textFields) {
    if (entry[key] != null && typeof entry[key] !== "string") return false
  }
  return (
    !entry.changeType ||
    ["new", "major", "minor", "patch", "version", "rollback", "content", "metadata"].includes(
      entry.changeType,
    )
  )
}

function normalizeRegistry(input: unknown, custom: boolean): Registry {
  if (!input || typeof input !== "object") {
    throw new Error("Invalid registry payload")
  }
  const raw = input as Record<string, unknown>
  if (raw.schemaVersion != null && raw.schemaVersion !== 1) {
    throw new Error("Unsupported registry version")
  }
  const list = raw.scripts
  if (!Array.isArray(list)) throw new Error("Missing or invalid scripts array")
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
    delete entry.registryOrigin
    // A custom feed cannot grant official status or skip installation review.
    entry.trust = custom ? "unverified" : normalizeTrust(source.trust)
    if (custom && !validCustomEntry(entry)) continue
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
  // An empty custom feed is valid. A broken feed must not wipe a previous result,
  // and the official branch still falls back to its release mirror when empty.
  if (!scripts.length && (!custom || list.length > 0)) throw new Error("Registry contains no valid scripts")
  return {
    schemaVersion: typeof raw.schemaVersion === "number" ? raw.schemaVersion : undefined,
    version: typeof raw.version === "number" ? raw.version : undefined,
    generatedAt: typeof raw.generatedAt === "string" ? raw.generatedAt : undefined,
    officialUpdatedAt: typeof raw.officialUpdatedAt === "string" ? raw.officialUpdatedAt : undefined,
    name: typeof raw.name === "string" ? raw.name : undefined,
    homepage: typeof raw.homepage === "string" ? raw.homepage : undefined,
    discover:
      raw.discover && typeof raw.discover === "object" ? (raw.discover as RegistryDiscover) : undefined,
    scripts,
  }
}

export async function fetchRegistry(address = upstream): Promise<Registry> {
  const custom = address !== upstream
  if (custom && !registryURL(address)) throw new Error("Invalid registry URL")
  let lastError: unknown = null
  for (const url of custom ? [address] : REGISTRY_URLS) {
    try {
      const response = await fetch(url, {
        timeout: 8,
        handleRedirect: custom ? async (request) => (registryURL(request.url) ? request : null) : undefined,
        headers: {
          Accept: "application/json",
          "Cache-Control": "no-cache",
        },
      })
      if (!response.ok) {
        throw new Error("HTTP " + String(response.status))
      }
      return normalizeRegistry(await response.json(), custom)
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
