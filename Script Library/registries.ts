import { useEffect, useMemo, useRef, useState } from "scripting"
import { fetchRegistry, upstream, registryURL, type Registry, type RegistryEntry } from "./registry"
import { storagePrefix } from "./settings"
import { entryKey } from "./catalog"

const storageKey = storagePrefix + "registries.v1"
type Source = { url: string; enabled: boolean }
type Row = Source & { data?: Registry; loading?: boolean; failed?: boolean }
type StoredSources = { upstreamEnabled: boolean; custom: Source[] }

function loadSources(): Source[] {
  let saved: StoredSources | null = null
  try {
    saved = Storage.get<StoredSources>(storageKey)
  } catch {
    // Keep the built-in registry available if local storage is unreadable.
  }
  // The upstream URL and priority are fixed. Only its switch is stored.
  const list: Source[] = [{ url: upstream, enabled: saved?.upstreamEnabled !== false }]
  if (Array.isArray(saved?.custom)) {
    const seen = new Set([upstream])
    for (const item of saved.custom) {
      const url = typeof item?.url === "string" && registryURL(item.url)
      if (!url || seen.has(url)) continue
      list.push({ url, enabled: item.enabled !== false })
      seen.add(url)
    }
  }
  return list
}

export function sourceName(url: string) {
  if (url === upstream) return "ScriptingApp/scripts"
  const [host, owner, repo] = url.slice(8).split("?")[0].split("/")
  return owner && repo && ["raw.githubusercontent.com", "github.com", "gitee.com"].includes(host)
    ? owner + "/" + repo
    : host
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
    const host = /^https:\/\/gitee\.com\//i.test(entry.sourceUrl || "") ? "gitee" : "github"
    return host + "/" + entry.repo.toLowerCase() + "/" + (entry.path || entry.originalSlug || entry.slug)
  }
  if (entry.package?.url) return entry.package.url
  if (entry.sourceUrl) return entry.sourceUrl + "/" + (entry.path || entry.originalSlug || entry.slug)
}

function merge(feeds: Registry[]): Registry | null {
  if (!feeds.length) return null
  if (feeds.length === 1 && !feeds[0].scripts[0]?.registryOrigin) return feeds[0]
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

async function read(url: string) {
  const data = await fetchRegistry(url)
  if (url === upstream) return data
  const name = sourceName(url)
  const origin = url.split("?")[0]
  for (const entry of data.scripts) {
    entry.registryOrigin = {
      name,
      generatedAt: data.generatedAt,
      key: entry.id || location(entry) || origin + ":" + entry.slug,
    }
  }
  return data
}

export function useRegistries() {
  const [rows, setRows] = useState<Row[]>(loadSources)
  const current = useRef(rows)
  const [checking, setChecking] = useState(false)
  const validating = useRef(false)
  // Loading indicators and failed refreshes should not reset searches or paged lists.
  const cache = useRef<{ feeds: Registry[]; registry: Registry | null }>({ feeds: [], registry: null })
  const registry = useMemo(() => {
    const feeds = rows.flatMap((row) => (row.enabled && row.data ? [row.data] : []))
    const last = cache.current.feeds
    if (feeds.length !== last.length || feeds.some((feed, i) => feed !== last[i])) {
      cache.current = { feeds, registry: merge(feeds) }
    }
    return cache.current.registry
  }, [rows])

  function update(next: Row[]) {
    current.current = next
    setRows(next)
  }

  function save(next: Row[]) {
    try {
      if (next[0]?.url !== upstream) return false
      const config: StoredSources = {
        upstreamEnabled: next[0].enabled,
        custom: next.slice(1).map(({ url, enabled }) => ({ url, enabled })),
      }
      if (!Storage.set(storageKey, config)) return false
    } catch {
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
    async function worker() {
      while (pending.length) {
        const row = pending.shift()!
        if (!current.current.includes(row)) continue
        let result: Row
        try {
          const data = await read(row.url)
          result = {
            ...row,
            loading: false,
            data: row.url === upstream ? keepLatest(row.data, data) : data,
          }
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
        previous.find((row) => row.url === config.url && row.enabled === config.enabled) || config,
    )
    if (next.length === previous.length && next.every((row, i) => previous[i] === row)) return
    update(next)
    if (fetchNew) {
      const added = next.filter((row) => row.enabled && !previous.includes(row))
      if (added.length) void refresh(new Set(added.map((row) => row.url)))
    }
  }

  async function setAddress(input: string, original?: string) {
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
      const data = enabled ? await read(url) : undefined
      sync()
      const latest = current.current
      if (latest.some((row) => row.url === url)) return "duplicateSource" as const
      if (original && !latest.some((row) => row.url === original && row.enabled === enabled))
        return "saveFailed" as const
      const source = { url, enabled, data }
      const next = original
        ? latest.map((row) => (row.url === original ? source : row))
        : [...latest, source]
      if (!save(next)) return "saveFailed" as const
    } catch {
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
      return enabled === null ? [] : [{ url, enabled }]
    })
    if (!save(next)) return false
    if (enabled) void refresh(new Set([url]))
    return true
  }

  useEffect(() => {
    void refresh()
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
