import {
  Button,
  EmptyView,
  HStack,
  Image,
  Menu,
  NavigationStack,
  ProgressView,
  ScrollView,
  Spacer,
  Tab,
  TabView,
  Text,
  VStack,
  ZStack,
  useEffect,
  useMemo,
  useObservable,
  useState,
  type CommonViewProps,
  type VirtualNode,
  type VStackProps,
} from "scripting"
import { entryKey } from "../catalog"
import { CatalogControls, useCatalog, useSearchResults } from "../CatalogView"
import { CommunityBanner } from "../RepositoryCards"
import { communityDestination } from "../RepositoryBrowser"
import { OfficialBanner, Highlights, Rows, useOpen, type Catalog, type GroupName } from "../Browse"
import { CardContainer, Carousel, type BrowseProps } from "../Cards"
import { ScriptDetail, SettingsSheet } from "../components"
import { t } from "../i18n"
import { useDebouncedQuery } from "../search"
import { PageBackground } from "../PageBackground"
import { accent, full, selected, supportsLiquidGlass } from "../theme"
import { zoomTransition, type ZoomSource } from "../zoom"
import type { Library } from "../useLibrary"

type PageProps = {
  library: Library
  path: Observable<boolean>
  active: boolean
  namespace?: NamespaceID
  zoom?: ZoomSource
  menu?: VirtualNode
  close: () => void
}

function detailDestination({
  library,
  path,
  active,
  close,
  zoom,
}: PageProps): CommonViewProps["navigationDestination"] {
  const current = active ? library.selectedEntry : null
  return {
    isPresented: active && path.value,
    content: current ? (
      <ScriptDetail
        key={entryKey(current)}
        entry={current}
        zoom={zoom}
        lang={library.lang}
        asOf={library.registry.generatedAt}
      />
    ) : (
      <EmptyView />
    ),
    onChanged: (value) => {
      path.setValue(value)
      if (!value && active) close()
    },
  }
}

function Page({
  field,
  destination,
  children,
  ...page
}: PageProps & {
  field?: Observable<string>
  destination?: CommonViewProps["navigationDestination"]
  children: VStackProps["children"]
}) {
  const l = page.library
  return (
    <NavigationStack>
      <ScrollView
        navigationTitle=""
        navigationBarTitleDisplayMode="inline"
        searchable={
          field
            ? {
                value: field,
                placement: !page.menu && supportsLiquidGlass ? "automatic" : "navigationBarDrawer",
                prompt: t("searchPrompt"),
              }
            : undefined
        }
        navigationContainerBackground={<PageBackground />}
        scrollContentBackground="hidden"
        toolbarBackgroundVisibility={{ visibility: "hidden", bars: ["navigationBar"] }}
        toolbar={{
          topBarLeading: l.onDismiss ? (
            <Button title="" systemImage="xmark" accessibilityLabel={t("close")} action={l.onDismiss} />
          ) : (
            page.menu
          ),
          topBarTrailing: (
            <HStack spacing={10}>
              {l.busy ? (
                <ProgressView />
              ) : (
                <Button
                  title=""
                  systemImage="arrow.clockwise"
                  accessibilityLabel={t("refresh")}
                  action={l.onRefresh}
                />
              )}
              <Button
                title=""
                systemImage="gearshape"
                accessibilityLabel={t("settingsTitle")}
                action={() => l.onSettingsChanged(true)}
              />
            </HStack>
          ),
        }}
        navigationDestination={destination ?? detailDestination(page)}
      >
        <VStack
          alignment="leading"
          spacing={17}
          frame={full}
          padding={{ horizontal: 20, top: 5, bottom: 30 }}
        >
          {l.error ? (
            <Text font="footnote" foregroundStyle="systemOrange">
              {t("loadFailedTitle") + " · " + t("loadFailedHint")}
            </Text>
          ) : null}
          <>{children}</>
        </VStack>
      </ScrollView>
    </NavigationStack>
  )
}

function Heading({ label, count }: { label: string; count?: number }) {
  return (
    <HStack spacing={12}>
      <Text font="largeTitle" fontWeight="bold" lineLimit={2} minScaleFactor={0.7}>
        {label}
      </Text>
      {count != null ? (
        <Text
          font="subheadline"
          fontWeight="semibold"
          foregroundStyle={accent}
          padding={{ horizontal: 10, vertical: 4 }}
          background={{ style: selected, shape: "capsule" }}
        >
          {String(count)}
        </Text>
      ) : null}
    </HStack>
  )
}

function SearchPage({
  catalog,
  onOpen,
  ...page
}: PageProps & { catalog: Catalog; onOpen: BrowseProps["onOpen"] }) {
  const { field, query } = useDebouncedQuery()
  const results = useSearchResults(catalog.filteredAll, page.library.lang, query)
  const [browse, setBrowse] = useState(false)
  useEffect(() => {
    if (query && browse) setBrowse(false)
  }, [browse, query])
  const ready = !!query || browse || catalog.options.filters.length > 0
  return (
    <Page {...page} field={field}>
      <Heading label={t("search")} />
      <CatalogControls catalog={catalog} count={results.length} />
      {ready ? (
        <>
          <Text font="headline">{t("results", { count: results.length })}</Text>
          <CardContainer>
            <Rows
              namespace={page.namespace}
              scope="search"
              entries={results}
              search
              order={catalog.options.order}
              lang={page.library.lang}
              onOpen={onOpen}
            />
          </CardContainer>
        </>
      ) : (
        <Button title={t("browseAll")} systemImage="square.grid.2x2" action={() => setBrowse(true)} />
      )}
      <Text font="footnote" foregroundStyle="secondaryLabel">
        {t("searchScopeHint")}
      </Text>
    </Page>
  )
}

function TodayPage({
  catalog,
  width,
  onOpen,
  ...page
}: PageProps & { catalog: Catalog; width: number; onOpen: BrowseProps["onOpen"] }) {
  const [section, setSection] = useState<{ name: GroupName; zoom?: ZoomSource } | null>(null)
  const group = catalog.highlights.find((item) => item.title === section?.name)
  const lang = page.library.lang
  const date = useMemo(
    () =>
      new Date().toLocaleDateString(lang === "en" ? "en-US" : "zh-CN", {
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
    [lang],
  )

  // Keep Today mounted. Only the visible list should present the script detail.
  const destination: CommonViewProps["navigationDestination"] = group
    ? {
        isPresented: true,
        onChanged: (visible) => {
          if (!visible) setSection(null)
        },
        content: (
          <ScrollView
            key={group.title}
            navigationTransition={zoomTransition(section?.zoom)}
            defaultScrollAnchor="top"
            navigationTitle={t(group.title)}
            navigationBarTitleDisplayMode="inline"
            navigationContainerBackground={<PageBackground />}
            scrollContentBackground="hidden"
            toolbarBackgroundVisibility={{ visibility: "hidden", bars: ["navigationBar"] }}
            navigationDestination={detailDestination(page)}
          >
            <CardContainer>
              <VStack
                alignment="leading"
                spacing={14}
                frame={full}
                padding={{ horizontal: 20, top: 5, bottom: 30 }}
              >
                <Text font="subheadline" foregroundStyle="secondaryLabel">
                  {t("listed", { count: group.entries.length })}
                </Text>
                <Rows
                  lang={lang}
                  onOpen={onOpen}
                  namespace={page.namespace}
                  scope={"all/" + group.title}
                  entries={group.entries}
                  order={group.order}
                  rank={group.title === "weekly"}
                />
              </VStack>
            </CardContainer>
          </ScrollView>
        ),
      }
    : undefined

  return (
    <Page {...page} destination={destination}>
      <VStack alignment="leading" spacing={18}>
        <HStack spacing={14}>
          <Heading label={t("todayTab")} />
          <Text font="subheadline" foregroundStyle="secondaryLabel">
            {date}
          </Text>
          <Spacer />
        </HStack>
        <Carousel
          namespace={page.namespace}
          entries={catalog.featured}
          lang={lang}
          onOpen={onOpen}
          width={width - 40}
        />
        <CardContainer>
          <Highlights
            namespace={page.namespace}
            catalog={catalog}
            lang={lang}
            onOpen={onOpen}
            more={(name, zoom) => setSection({ name, zoom })}
          />
        </CardContainer>
      </VStack>
    </Page>
  )
}

const tabs = [
  ["todayTab", "sparkles"],
  ["officialTab", "checkmark.seal.fill"],
  ["communityTab", "person.2.fill"],
  ["search", "magnifyingglass"],
] as const

export function IOSLibraryTabs({
  library: l,
  width,
  namespace,
}: {
  library: Library
  width: number
  namespace?: NamespaceID
}) {
  const home = !l.onDismiss
  const initialTab = l.repos.path ? 2 : 0
  const [homeTab, setHomeTab] = useState(initialTab)
  const tab = useObservable(initialTab)
  const today = useObservable(!!l.selectedEntry && initialTab === 0),
    official = useObservable(false),
    community = useObservable(!!l.selectedEntry && initialTab === 2),
    search = useObservable(false)
  const paths = [today, official, community, search]
  const [detail, setDetail] = useState<{ tab: number; zoom?: ZoomSource }>({
    tab: l.selectedEntry ? initialTab : -1,
  })
  // Build a full catalog list only when its tab is visited. Keep its ScrollView
  // and navigation root mounted so leaving Search doesn't reset its position.
  const [visited, setVisited] = useState(1 | (1 << initialTab))
  useEffect(() => {
    if (home) return
    const mark = (i: number) => setVisited((bits) => bits | (1 << i))
    tab.subscribe(mark)
    return () => tab.unsubscribe(mark)
  }, [tab, home])
  const catalog = useCatalog(l.registry.scripts, l.lang, "", !!l.selectedEntry)
  const open = useOpen(catalog.visit, (e, zoom) => {
    const i = home ? homeTab : tab.value
    paths.forEach((path, k) => {
      if (k !== i && path.value) path.setValue(false)
    })
    setDetail({ tab: i, zoom })
    l.onOpen(e)
    paths[i].setValue(true)
  })
  function close() {
    setDetail({ tab: -1 })
    paths.forEach((p) => {
      if (p.value) p.setValue(false)
    })
    l.onCloseDetail()
  }
  const [currentTitle, currentSymbol] = tabs[homeTab]
  const menu = home ? (
    <Menu
      label={<Image systemName={currentSymbol} accessibilityLabel={t("nav") + " · " + t(currentTitle)} />}
    >
      {tabs.map(([key, symbol], i) => (
        <Button
          key={key}
          title={t(key)}
          systemImage={homeTab === i ? "checkmark" : symbol}
          action={() => {
            if (i !== 2 && l.repos.path) l.repos.close()
            setHomeTab(i)
          }}
        />
      ))}
    </Menu>
  ) : undefined
  function page(i: number) {
    return { library: l, path: paths[i], active: detail.tab === i, close, namespace, zoom: detail.zoom, menu }
  }
  function content(i: number) {
    if (i === 0) return <TodayPage {...page(0)} catalog={catalog} width={width} onOpen={open} />
    if (i === 3) return <SearchPage {...page(3)} catalog={catalog} onOpen={open} />
    const first = i === 1
    const entries = first ? catalog.filteredOfficial : catalog.filteredCommunity
    const props = page(i)
    const destination = first
      ? undefined
      : communityDestination({
          repos: l.repos,
          lang: l.lang,
          onOpen: open,
          namespace,
          seen: catalog.seen,
          width,
          detail: detailDestination(props),
        })
    return (
      <Page key={String(i)} {...props} destination={destination}>
        <Heading label={t(first ? "officialTab" : "communityTab")} count={entries.length} />
        {first ? (
          <OfficialBanner />
        ) : (
          <CommunityBanner directory={l.repos.directory} namespace={namespace} open={l.repos.open} />
        )}
        <CatalogControls catalog={catalog} count={entries.length} />
        {home || visited & (1 << i) ? (
          <CardContainer>
            <Rows
              namespace={namespace}
              scope={first ? "official" : "community"}
              entries={entries}
              lang={l.lang}
              order={catalog.options.order}
              onOpen={open}
            />
          </CardContainer>
        ) : null}
      </Page>
    )
  }
  return (
    <ZStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      sheet={{
        isPresented: l.showSettings,
        onChanged: l.onSettingsChanged,
        content: l.showSettings ? <SettingsSheet library={l} /> : <EmptyView />,
      }}
    >
      {home ? (
        content(homeTab)
      ) : (
        <TabView
          selection={tab}
          tint="#6554EF"
          tabViewStyle="sidebarAdaptable"
          tabBarMinimizeBehavior={supportsLiquidGlass ? "onScrollDown" : "never"}
          tabViewSearchActivation={supportsLiquidGlass ? "searchTabSelection" : undefined}
        >
          {tabs.map(([key, symbol], i) => (
            <Tab
              key={key}
              title={i === 3 ? "" : t(key)}
              systemImage={symbol}
              value={i}
              role={i === 3 ? "search" : undefined}
            >
              {content(i)}
            </Tab>
          ))}
        </TabView>
      )}
    </ZStack>
  )
}
