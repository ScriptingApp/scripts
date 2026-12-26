import { Button, Divider, HStack, Menu, Spacer, Text, VStack, useMemo, useState } from "scripting"
import { filters, orders, entryKey, revision, select, toggleFilter, changedSinceVisit,
  type Options, type Order, type Seen } from "./catalog"
import { t, formatDateTime, type Lang } from "./i18n"
import { storagePrefix } from "./settings"
import { displayName, displaySummary, type RegistryEntry } from "./registry"

function saved<T>(key: string): T | undefined {
  try { return Storage.get<T>(storagePrefix + key) ?? undefined } catch { return undefined }
}

function save(key: string, value: Options | Seen) {
  try { Storage.set(storagePrefix + key, value) } catch (error) { console.warn(error) }
}

function dailyFeaturedEntries(entries: RegistryEntry[], count: number) {
  const day = Math.floor(Date.now() / 86_400_000);
  return entries
    .map(function (entry, index) {
      let score = day + index * 17;
      for (let i = 0; i < entry.slug.length; i++) {
        score = (score * 31 + entry.slug.charCodeAt(i)) % 1_000_003;
      }
      return { entry, score };
    })
    .sort((left, right) => right.score - left.score)
    .slice(0, count)
    .map((item) => item.entry);
}

const searchIndex = new WeakMap<RegistryEntry, Partial<Record<Lang, string>>>()

function searchable(entry: RegistryEntry, lang: Lang) {
  const localized = searchIndex.get(entry) || {}
  if (localized[lang] === undefined) {
    localized[lang] = [
      displayName(entry, lang), displaySummary(entry, lang), entry.slug, entry.originalSlug,
      entry.id, entry.repo, entry.author?.name, entry.author?.github, ...(entry.tags || []),
      ...(entry.languages || []), ...(entry.dependencies || []), ...(entry.platforms || []),
      ...(entry.capabilities || []), ...(entry.permissions || []),
    ].filter(Boolean).join(" ").toLocaleLowerCase()
    searchIndex.set(entry, localized)
  }
  return localized[lang]!
}

// Bound the JavaScript view tree too, before SwiftUI lays out the lazy stack/grid.
export function useRowWindow(entries: RegistryEntry[], batch = 24) {
  const [page, setPage] = useState<{ entries: RegistryEntry[]; count: number } | null>(null)
  const count = page?.entries === entries ? page.count : batch
  const rows = useMemo(() => entries.slice(0, count), [entries, count])
  function advance() {
    setPage(previous => previous?.entries === entries && previous.count > count
      ? previous : { entries, count: count + batch })
  }
  return { rows, more: count < entries.length ? advance : undefined }
}

export function useSearchResults(entries: RegistryEntry[], lang: Lang, query: string) {
  const needle = query.trim().toLocaleLowerCase()
  return useMemo(() => needle
    ? entries.filter(entry => searchable(entry, lang).includes(needle)) : entries, [entries, lang, needle])
}

export function useCatalog(entries: RegistryEntry[], lang: Lang, query = "") {
  const [options, setOptions] = useState<Options>(() => {
    const pref = saved<Options>("catalog")
    return {
      order: pref && orders.includes(pref.order) ? pref.order : "recent",
      filters: Array.isArray(pref?.filters) ? pref.filters.filter(f => filters.includes(f)) : [],
    }
  })
  const [seen, setSeen] = useState<Seen>(() => saved<Seen>("visits") || {})
  // Reading a detail only affects the list when the unread filter is active.
  const visits = options.filters.includes("unread") ? seen : undefined
  const selected = useMemo(() => select(entries, options, visits), [entries, options, visits])
  const unread = useMemo(() => entries.filter(e => changedSinceVisit(e, seen)), [entries, seen])
  const filteredAll = useSearchResults(selected, lang, query)
  const filteredOfficial = useMemo(() => filteredAll.filter(e => e.trust === "official"), [filteredAll])
  const filteredCommunity = useMemo(() => filteredAll.filter(e => e.trust !== "official"), [filteredAll])
  const officialCount = useMemo(() => entries.filter(e => e.trust === "official").length, [entries])
  const day = Math.floor(Date.now() / 86_400_000)
  const featured = useMemo(() => dailyFeaturedEntries(entries, 5), [entries, day])
  const latest = useMemo(() => {
    function top(order: "versionUpdates" | "newest") {
      const field = order === "newest" ? "addedAt" : "versionUpdatedAt"
      return select(entries.filter(e => e.status !== "unavailable" && e[field]), { order, filters: [] }).slice(0, 3)
    }
    return [
      { title: "versionUpdates", entries: top("versionUpdates"), order: "versionUpdates" },
      { title: "newest", entries: top("newest"), order: "newest" },
    ] as const
  }, [entries])
  const highlights = [{ title: "unread", entries: unread, order: "recent" }, ...latest] as const

  function visit(entry: RegistryEntry) {
    const key = entryKey(entry)
    if (seen[key] === revision(entry)) return
    const next = { ...seen, [key]: revision(entry) }
    setSeen(next)
    save("visits", next)
  }
  function update(next: Options) {
    setOptions(next)
    save("catalog", next)
  }
  return { filteredAll, filteredOfficial, filteredCommunity, officialCount, featured, highlights, options, visit, update }
}

export function CatalogControls({ catalog, count }: { catalog: ReturnType<typeof useCatalog>; count: number }) {
  const { options, update } = catalog
  const active = options.filters
  return (
    <VStack alignment="leading" spacing={6}>
      <HStack spacing={12}>
        <Menu title={t(options.order)} systemImage="arrow.up.arrow.down">
          {orders.map(order => (
            <Button key={order} title={t(order)} systemImage={order === options.order ? "checkmark" : undefined}
              action={() => update({ ...options, order })} />
          ))}
        </Menu>
        <Spacer />
        <Text font="subheadline" foregroundStyle="secondaryLabel">{String(count)}</Text>
        <Menu title={t("filter")} systemImage={active.length ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle"}>
          {filters.map(f => (
            <Button key={f} title={t(f)} systemImage={active.includes(f) ? "checkmark" : undefined}
              action={() => update({ ...options, filters: toggleFilter(active, f) })} />
          ))}
          <Divider />
          <Button title={t("reset")} action={() => update({ ...options, filters: [] })} />
        </Menu>
      </HStack>
      {active.length ? <Text font="caption" foregroundStyle="secondaryLabel">{active.map(f => t(f)).join(" · ")}</Text> : null}
    </VStack>
  )
}

export function ActivityLine({ entry: e, order }: { entry: RegistryEntry; order?: Order }) {
  const date = order === "newest" ? e.addedAt : order === "versionUpdates" ? e.versionUpdatedAt : e.updatedAt
  const detail = order === "downloads" ? (e.downloadCount != null ? "↓ " + e.downloadCount : "") :
    order === "stars" ? (e.repoStars != null ? "★ " + e.repoStars : "") :
    date ? formatDateTime(date).slice(0, 10) : ""
  const version = e.versionSource === "fallback" || !e.version ? "" :
    order === "versionUpdates" && e.previousVersion ? e.previousVersion + " → " + e.version : "v" + e.version
  const method = e.installMethod === "release" ? t("installRelease") : e.installMethod === "directory" ? t("installDirectory") : ""
  return (
    <Text font="caption2" foregroundStyle={e.status === "unavailable" ? "systemOrange" : "secondaryLabel"} lineLimit={2}>
      {e.status === "unavailable" ? t("unavailable") : [version, detail, method].filter(Boolean).join(" · ")}
    </Text>
  )
}
