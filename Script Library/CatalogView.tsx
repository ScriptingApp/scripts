import { Button, Divider, HStack, Menu, Spacer, Text, VStack, useMemo, useRef, useState } from "scripting"
import {
  filters,
  availableOrders,
  entryKey,
  revision,
  select,
  toggleFilter,
  changedSinceVisit,
  type Options,
  type Seen,
} from "./catalog"
import { t, type Lang } from "./i18n"
import { storagePrefix } from "./settings"
import { displayName, displaySummary, type RegistryEntry } from "./registry"

function saved<T>(key: string): T | undefined {
  try {
    return Storage.get<T>(storagePrefix + key) ?? undefined
  } catch {
    return undefined
  }
}

function save(key: string, value: Options | Seen) {
  try {
    Storage.set(storagePrefix + key, value)
  } catch (error) {
    console.warn(error)
  }
}

function dailyFeaturedEntries(entries: RegistryEntry[], day: number, count: number) {
  return entries
    .map(function (entry, index) {
      let score = day + index * 17
      for (let i = 0; i < entry.slug.length; i++) {
        score = (score * 31 + entry.slug.charCodeAt(i)) % 1_000_003
      }
      return { entry, score }
    })
    .sort((left, right) => right.score - left.score)
    .slice(0, count)
    .map((item) => item.entry)
}

const searchIndex = new WeakMap<RegistryEntry, Partial<Record<Lang, string>>>()

function searchable(entry: RegistryEntry, lang: Lang) {
  const localized = searchIndex.get(entry) || {}
  if (localized[lang] === undefined) {
    localized[lang] = [
      displayName(entry, lang),
      entry.name,
      ...Object.values(entry.localizedNames || {}),
      displaySummary(entry, lang),
      entry.slug,
      entry.originalSlug,
      entry.id,
      entry.repo,
      entry.author?.name,
      entry.author?.github,
      ...(entry.tags || []),
      ...(entry.languages || []),
      ...(entry.dependencies || []),
      ...(entry.platforms || []),
      ...(entry.capabilities || []),
      ...(entry.permissions || []),
    ]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase()
    searchIndex.set(entry, localized)
  }
  return localized[lang]!
}

// Bound the JavaScript view tree too, before SwiftUI lays out the lazy stack/grid.
export function useRowWindow<T>(entries: T[], batch: number) {
  const [page, setPage] = useState<{ entries: T[]; count: number } | null>(null)
  const count = page?.entries === entries ? page.count : batch
  const rows = useMemo(() => entries.slice(0, count), [entries, count])
  function advance() {
    setPage((previous) =>
      previous?.entries === entries && previous.count > count ? previous : { entries, count: count + batch },
    )
  }
  const moreButton = count < entries.length ? (
    <Button
      key={"more/" + rows.length}
      title={t("showMore")}
      action={advance}
      onAppear={advance}
      padding={12}
    />
  ) : null
  return { rows, moreButton }
}

export function useSearchResults(entries: RegistryEntry[], lang: Lang, query: string) {
  const needle = query.trim().toLocaleLowerCase()
  return useMemo(
    () => (needle ? entries.filter((entry) => searchable(entry, lang).includes(needle)) : entries),
    [entries, lang, needle],
  )
}

export function useCatalog(entries: RegistryEntry[], lang: Lang, query: string, reading: boolean) {
  const [preference, setPreference] = useState<Options>(() => {
    const pref = saved<Options>("catalog")
    return {
      order: pref?.order ?? "recent",
      filters: Array.isArray(pref?.filters) ? pref.filters.filter((f) => filters.includes(f)) : [],
    }
  })
  const orders = useMemo(() => availableOrders(entries), [entries])
  const options = useMemo<Options>(() => {
    if (orders.includes(preference.order)) return preference
    const current = preference.order === "downloads" && orders.includes("currentDownloads")
    return { ...preference, order: current ? "currentDownloads" : "recent" }
  }, [preference, orders])
  // The detail route already schedules a render. Only invalidate the visible lists
  // if reading a script changes unread membership or a new index arrives.
  const history = useRef<Seen | null>(null)
  if (!history.current) history.current = saved<Seen>("visits") || {}
  const source = useRef({ entries, seen: history.current, dirty: false })
  if (!reading && (source.current.dirty || source.current.entries !== entries)) {
    source.current = { entries, seen: history.current, dirty: false }
  }
  const seen = source.current.seen
  const visits = options.filters.includes("unread") ? seen : undefined
  const selected = useMemo(() => select(entries, options, visits), [entries, options, visits])
  const unread = useMemo(() => entries.filter((e) => changedSinceVisit(e, seen)), [entries, seen])
  const filteredAll = useSearchResults(selected, lang, query)
  const filteredOfficial = useMemo(() => filteredAll.filter((e) => e.trust === "official"), [filteredAll])
  const filteredCommunity = useMemo(() => filteredAll.filter((e) => e.trust !== "official"), [filteredAll])
  const officialCount = useMemo(() => entries.filter((e) => e.trust === "official").length, [entries])
  const day = Math.floor(Date.now() / 86_400_000)
  const featured = useMemo(
    () =>
      dailyFeaturedEntries(
        entries.filter((e) => e.status !== "unavailable"),
        day,
        5,
      ),
    [entries, day],
  )
  const { weekly, versionUpdates, newest } = useMemo(() => {
    const fields = {
      newest: "addedAt",
      versionUpdates: "versionUpdatedAt",
      weekly: "downloadCount7d",
    } as const
    function top(order: keyof typeof fields) {
      const field = fields[order]
      return select(
        entries.filter((e) => e.status !== "unavailable" && e[field]),
        { order, filters: [] },
      )
    }
    return { weekly: top("weekly"), versionUpdates: top("versionUpdates"), newest: top("newest") }
  }, [entries])
  const highlights = useMemo(
    () =>
      [
        { title: "weekly", entries: weekly, order: "weekly" },
        { title: "unread", entries: unread, order: "recent" },
        { title: "versionUpdates", entries: versionUpdates, order: "versionUpdates" },
        { title: "newest", entries: newest, order: "newest" },
      ] as const,
    [weekly, unread, versionUpdates, newest],
  )

  function visit(entry: RegistryEntry) {
    const key = entryKey(entry)
    const current = revision(entry)
    if (history.current?.[key] === current) return
    if (changedSinceVisit(entry, source.current.seen)) source.current.dirty = true
    const next = { ...history.current, [key]: current }
    history.current = next
    save("visits", next)
  }
  function update(next: Options) {
    setPreference(next)
    save("catalog", next)
  }
  return {
    filteredAll,
    filteredOfficial,
    filteredCommunity,
    officialCount,
    seen,
    featured,
    highlights,
    orders,
    options,
    visit,
    update,
  }
}

export function CatalogControls({
  catalog,
  count,
}: {
  catalog: Pick<ReturnType<typeof useCatalog>, "orders" | "options" | "update">
  count: number
}) {
  const { orders, options, update } = catalog
  const active = options.filters
  return (
    <VStack alignment="leading" spacing={6}>
      <HStack spacing={12}>
        <Menu title={t(options.order)} systemImage="arrow.up.arrow.down">
          {orders.map((order) => (
            <Button
              key={order}
              title={t(order)}
              systemImage={order === options.order ? "checkmark" : undefined}
              action={() => update({ ...options, order })}
            />
          ))}
        </Menu>
        <Spacer />
        <Text font="subheadline" foregroundStyle="secondaryLabel">
          {String(count)}
        </Text>
        <Menu
          title={t("filter")}
          systemImage={
            active.length ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle"
          }
        >
          {filters.map((f) => (
            <Button
              key={f}
              title={t(f)}
              systemImage={active.includes(f) ? "checkmark" : undefined}
              action={() => update({ ...options, filters: toggleFilter(active, f) })}
            />
          ))}
          <Divider />
          <Button title={t("reset")} action={() => update({ ...options, filters: [] })} />
        </Menu>
      </HStack>
      {active.length ? (
        <Text font="caption" foregroundStyle="secondaryLabel">
          {active.map((f) => t(f)).join(" · ")}
        </Text>
      ) : null}
    </VStack>
  )
}
