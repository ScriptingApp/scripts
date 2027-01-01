import {
  Button,
  HStack,
  Image,
  LazyVStack,
  Text,
  VStack,
  useCallback,
  useMemo,
  useRef,
  type VirtualNode,
} from "scripting"
import { entryKey, type Order } from "./catalog"
import { type useCatalog, useRowWindow } from "./CatalogView"
import { ScriptRow, SectionTitle, type BrowseProps } from "./Cards"
import { t } from "./i18n"
import { accent, full, roundedShape, selected } from "./theme"
import { zoomSource, type ZoomSource } from "./zoom"
import type { RegistryEntry } from "./registry"

export type Catalog = ReturnType<typeof useCatalog>
export type GroupName = Catalog["highlights"][number]["title"]
export function useOpen(visit: Catalog["visit"], open: BrowseProps["onOpen"]) {
  const ref = useRef({ visit, open })
  ref.current = { visit, open }
  return useCallback((e: RegistryEntry, source?: ZoomSource) => {
    ref.current.open(e, source)
    ref.current.visit(e)
  }, [])
}

export function Rows({
  entries,
  namespace,
  scope,
  lang,
  order,
  onOpen,
  search = false,
  rank = false,
}: BrowseProps & {
  entries: RegistryEntry[]
  order: Order
  scope?: string
  search?: boolean
  rank?: boolean
}) {
  const { rows, more } = useRowWindow(entries, search ? 10 : 18)
  const rowFor = useMemo(() => {
    const saved = new WeakMap<RegistryEntry, VirtualNode>()
    return (e: RegistryEntry, i: number) => {
      const view = saved.get(e)
      if (view) return view
      const row = (
        <ScriptRow
          key={entryKey(e)}
          entry={e}
          lang={lang}
          order={order}
          onOpen={onOpen}
          namespace={namespace}
          scope={scope}
          search={search}
          rank={rank ? i + 1 : undefined}
        />
      )
      saved.set(e, row)
      return row
    }
  }, [entries, lang, order, onOpen, search, rank, namespace, scope])
  return entries.length ? (
    <LazyVStack spacing={9}>
      {rows.map(rowFor)}
      {more ? (
        <Button key={"more" + rows.length} title={t("showMore")} action={more} onAppear={more} padding={12} />
      ) : null}
    </LazyVStack>
  ) : (
    <Text foregroundStyle="secondaryLabel">{t("noResults")}</Text>
  )
}
export function Highlights({
  catalog,
  more,
  ...row
}: BrowseProps & { catalog: Catalog; more: (group: GroupName, source?: ZoomSource) => void }) {
  return (
    <VStack spacing={19} alignment="leading">
      {catalog.highlights.map((g) =>
        g.entries.length ? (
          <VStack key={g.title} spacing={7}>
            <SectionTitle
              title={t(g.title)}
              subtitle={g.title === "weekly" ? t("increment") : undefined}
              zoom={zoomSource(row.namespace, "all/" + g.title)}
              action={(source) => more(g.title, source)}
            />
            <VStack spacing={8}>
              {g.entries.slice(0, 3).map((e, i) => (
                <ScriptRow
                  key={entryKey(e)}
                  entry={e}
                  {...row}
                  scope={"today/" + g.title}
                  rank={g.title === "weekly" ? i + 1 : undefined}
                  order={g.order}
                />
              ))}
            </VStack>
          </VStack>
        ) : null,
      )}
    </VStack>
  )
}

export function Banner({ official }: { official: boolean }) {
  const tint = official ? "systemBlue" : accent
  return (
    <HStack
      spacing={8}
      padding={16}
      frame={full}
      background={{
        style: official ? { light: "#DDEBFF", dark: "#1F3150" } : selected,
        shape: roundedShape(20),
      }}
    >
      <VStack spacing={7} alignment="leading" frame={full}>
        <Text font="headline" foregroundStyle={tint}>
          {t(official ? "officialBanner" : "communityBanner")}
        </Text>
        <Text font="subheadline" foregroundStyle="secondaryLabel">
          {t(official ? "officialFooter" : "communityHint")}
        </Text>
      </VStack>
      <Image
        systemName={official ? "checkmark.seal.fill" : "person.2.fill"}
        foregroundStyle={tint}
        font={26}
        frame={{ width: 58, height: 58 }}
        background={{
          style: { light: "rgba(255,255,255,0.68)", dark: "rgba(255,255,255,0.1)" },
          shape: "circle",
        }}
      />
    </HStack>
  )
}
