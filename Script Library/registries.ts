import { useEffect, useMemo, useRef, useState } from "scripting"
import {
  fetchRegistry,
  upstream,
  registryURL,
  type Registry,
  type RegistryEntry,
  type RegistryTrace,
} from "./registry"
import { t } from "./i18n"
import { storagePrefix } from "./settings"
import { entryKey } from "./catalog"
import { isGitee } from "./releases"
import { readSnapshot, rememberSnapshot, removeSnapshot } from "./registryCache"

const storageKey = storagePrefix + "registries.v1"
const gitee = "https://raw.giteeusercontent.com/BlackkCCCat/scripting-unofficial/raw/registry/registry.json"
type Source = { url: string; enabled: boolean; name?: string }
type Row = Source & { data?: Registry; loading?: boolean; failed?: boolean }
type StoredSources = { upstreamEnabled: boolean; custom: Source[]; giteeRemoved?: boolean }

function loadSources(): Source[] {
  let saved: StoredSources | null
  try {
    saved = Storage.get<StoredSources>(storageKey)
  } catch {
    // Do not request optional sources when their saved switches are unreadable.
    return [{ url: upstream, enabled: true }]
  }
  // The upstream URL and priority are fixed. Only its switch is stored.
  const list: Source[] = [{ url: upstream, enabled: saved?.upstreamEnabled !== false }]
  const seen = new Set([upstream])
  const custom = Array.isArray(saved?.custom) ? saved.custom : []
  for (const item of custom) {
    const url = typeof item?.url === "string" && registryURL(item.url)
    if (!url || seen.has(url)) continue
    const name = typeof item.name === "string" ? item.name.trim() : undefined
    list.push({ url, enabled: item.enabled !== false, name })
    seen.add(url)
  }
  // Respect earlier manual additions, including disabled ones, and keep their priority.
  if (!saved?.giteeRemoved && !seen.has(gitee)) list.push({ url: gitee, enabled: true })
  return list
}

const repositoryHosts = new Set([
  "raw.githubusercontent.com",
  "github.com",
  "gitee.com",
  "raw.giteeusercontent.com",
])

export function sourceName(url: string, name?: string) {
  const title = name?.trim()
  if (title) return title
  const [host, owner, repo] = url.slice(8).split("?")[0].split("/")
  return owner && repo && repositoryHosts.has(host) ? owner + "/" + repo : host
}

function keepLatest(previous: Registry | undefined, next: Registry) {
  if (previous?.version == null || next.version == null) return next
  if (next.version < previous.version) return previous
  if (
    next.version === previous.version &&
    (next.generatedAt === previous.generatedAt ||
      Date.parse(next.generatedAt || "") < Date.parse(previous.generatedAt || ""))
  )
    return previous
  return next
}

// Match mirrors by stable ID or source path. Unrelated projects may share a slug.
function location(entry: RegistryEntry) {
  if (entry.repo) {
    const host = isGitee(entry) ? "gitee" : "github"
    return host + "/" + entry.repo.toLowerCase() + "/" + (entry.path || entry.originalSlug || entry.slug)
  }
  if (entry.package?.url) return entry.package.url
  if (entry.sourceUrl) return entry.sourceUrl + "/" + (entry.path || entry.originalSlug || entry.slug)
}

function merge(feeds: Registry[], builtIn?: Registry): Registry | null {
  if (!feeds.length) return null
  if (feeds.length === 1 && feeds[0] === builtIn) return builtIn
  const scripts: RegistryEntry[] = []
  const seen = new Set<string>()
  const paths = new Set<string>()
  for (const feed of feeds) {
    for (const entry of feed.scripts) {
      const id = entryKey(entry)
      const path = location(entry)
      if (seen.has(id) || (path && paths.has(path))) continue
      scripts.push(entry)
      seen.add(id)
      if (path) paths.add(path)
    }
  }
  return { ...feeds[0], scripts }
}

function withOrigin(url: string, data: Registry) {
  const name = sourceName(url, data.name)
  const origin = url.split("?")[0]
  for (const entry of data.scripts) {
    entry.registryOrigin = {
      name,
      generatedAt: data.generatedAt,
      key: url === upstream ? entryKey(entry) : entry.id || location(entry) || origin + ":" + entry.slug,
    }
  }
  return data
}

function restore(source: Source): Row {
  if (!source.enabled) return source
  const cached = readSnapshot(source.url)
  if (!cached) return source
  return { ...source, data: withOrigin(source.url, cached), name: cached.name?.trim() }
}

export function useRegistries() {
  // Start with cached content and the right toolbar state in the very first frame.
  const [rows, setRows] = useState<Row[]>(() =>
    loadSources().map((source) => ({ ...restore(source), loading: source.enabled })),
  )
  const current = useRef(rows)
  const [checking, setChecking] = useState(false)
  const validating = useRef(false)
  // Loading indicators and failed refreshes should not reset searches or paged lists.
  const cache = useRef<{ feeds: Registry[]; registry: Registry | null }>({ feeds: [], registry: null })
  const registry = useMemo(() => {
    const feeds = rows.flatMap((row) => (row.enabled && row.data ? [row.data] : []))
    const last = cache.current.feeds
    if (feeds.length !== last.length || feeds.some((feed, i) => feed !== last[i])) {
      cache.current = { feeds, registry: merge(feeds, rows[0]?.data) }
    }
    return cache.current.registry
  }, [rows])

  function update(next: Row[]) {
    current.current = next
    setRows(next)
  }

  function save(next: Row[], trace?: RegistryTrace) {
    try {
      if (next[0]?.url !== upstream) return false
      const config: StoredSources = {
        upstreamEnabled: next[0].enabled,
        giteeRemoved: !next.some((row) => row.url === gitee),
        custom: next
          .slice(1)
          .map(({ url, enabled, name }) => (name ? { url, enabled, name } : { url, enabled })),
      }
      if (!Storage.set(storageKey, config)) {
        trace?.log("Storage.set → false")
        return false
      }
    } catch (error) {
      if (trace) throw error
      return false
    }
    update(next)
    return true
  }

  // Only the exact row that started a request can publish it. Disabling or
  // removing a source also invalidates any outstanding response for that URL.
  async function refresh(targets?: Set<string>) {
    const pending: Row[] = []
    const next = current.current.map((row) => {
      if (!row.enabled || row.loading || (targets && !targets.has(row.url))) return row
      const request = { ...row, loading: true, failed: false }
      pending.push(request)
      return request
    })
    if (!pending.length) return
    update(next)
    await fetchRows(pending)
  }

  async function fetchRows(pending: Row[]) {
    async function worker() {
      while (pending.length) {
        const row = pending.shift()!
        if (!current.current.includes(row)) continue
        let result: Row
        try {
          const incoming = await fetchRegistry(row.url)
          if (!current.current.includes(row)) continue
          const latest = row.url === upstream ? keepLatest(row.data, incoming) : incoming
          const data =
            latest === row.data
              ? row.data
              : rememberSnapshot(row.url, withOrigin(row.url, latest), row.data)
          result = { ...row, loading: false, data, name: data.name?.trim() }
        } catch {
          result = { ...row, loading: false, failed: true }
        }
        if (current.current.includes(row)) update(current.current.map((r) => (r === row ? result : r)))
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, pending.length) }, worker))
  }

  // Home Tab and a standalone window can coexist. Reuse data for unchanged sources.
  function sync(fetchNew = true) {
    const previous = current.current
    const next = loadSources().map(
      (config) =>
        previous.find((row) => row.url === config.url && row.enabled === config.enabled) || restore(config),
    )
    if (next.length === previous.length && next.every((row, i) => previous[i] === row)) return
    update(next)
    if (fetchNew) {
      const added = next.filter((row) => row.enabled && !previous.includes(row))
      if (added.length) void refresh(new Set(added.map((row) => row.url)))
    }
  }

  async function setAddress(input: string, original?: string, trace?: RegistryTrace) {
    trace?.log(t("checkAddress"))
    if (original === upstream || validating.current) return "saveFailed" as const
    const url = registryURL(input)
    if (!url) return "invalidSource" as const
    if (url === original) return
    sync()
    const previous = current.current.find((row) => row.url === original)
    if (original && !previous) return "saveFailed" as const
    if (current.current.some((row) => row.url === url)) return "duplicateSource" as const
    const enabled = previous?.enabled ?? true
    validating.current = true
    setChecking(true)
    try {
      // Disabled sources remain offline, including when their address changes.
      if (!enabled) trace?.log(t("registryOffline"))
      const data = enabled ? withOrigin(url, await fetchRegistry(url, trace)) : undefined
      if (trace?.signal.aborted) return
      sync()
      const latest = current.current
      if (latest.some((row) => row.url === url)) return "duplicateSource" as const
      if (original && !latest.some((row) => row.url === original && row.enabled === enabled))
        return "saveFailed" as const
      const source = { url, enabled, data, name: data?.name?.trim() }
      const next = original
        ? latest.map((row) => (row.url === original ? source : row))
        : [...latest, source]
      trace?.log(t("registrySaving"))
      if (!save(next, trace)) return "saveFailed" as const
      if (original) removeSnapshot(original)
      if (data) rememberSnapshot(url, data)
    } catch (error) {
      if (trace) throw error
      return "sourceInvalidData" as const
    } finally {
      validating.current = false
      setChecking(false)
    }
  }

  function change(url: string, enabled: boolean | null) {
    if (enabled !== null && typeof enabled !== "boolean") return false
    if (url === upstream && enabled === null) return false
    sync()
    const next = current.current.flatMap((row) => {
      if (row.url !== url) return [row]
      return enabled === null ? [] : [restore({ url, enabled, name: row.name })]
    })
    if (!save(next)) return false
    if (enabled === null) removeSnapshot(url)
    if (enabled) void refresh(new Set([url]))
    return true
  }

  useEffect(() => {
    void fetchRows(current.current.filter((row) => row.loading))
  }, [])

  return {
    registry,
    sources: { rows, checking, setAddress, change, sync },
    busy: rows.some((row) => row.loading),
    failed: rows.some((row) => row.failed),
    onRefresh: () => {
      sync(false)
      return refresh()
    },
  }
}
