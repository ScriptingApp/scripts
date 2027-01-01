import {
  Button,
  Divider,
  EmptyView,
  HStack,
  Image,
  LazyVStack,
  Menu,
  NavigationStack,
  ProgressView,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
  useState,
  type CommonViewProps,
  type VirtualNode,
} from "scripting"
import { entryKey, type Filter } from "../catalog"
import { CatalogControls, useCatalog } from "../CatalogView"
import { CommunityBanner } from "../RepositoryCards"
import { communityDestination, RepositoryBrowser } from "../RepositoryBrowser"
import { OfficialBanner, Highlights, Rows, SearchBar, useOpen, type Catalog } from "../Browse"
import { CardContainer, Carousel, SectionTitle, ScriptRow, type BrowseProps } from "../Cards"
import { IconButton, ScriptDetail, SettingsSheet } from "../components"
import { t, type StringKey } from "../i18n"
import { isMac } from "../platform"
import { useDebouncedQuery } from "../search"
import { PageBackground } from "../PageBackground"
import { accent, full, roundedShape, selected, glassSurface } from "../theme"
import type { Library } from "../useLibrary"
import { zoomSource, zoomTransition, type ZoomSource } from "../zoom"
import { MacDetailSheet } from "./DetailWindow"
import { TopCard } from "./Cards"
import { columnCount, gridPadding } from "./gridWindow"
import { WindowedGrid } from "./WindowedGrid"
import type { RegistryEntry } from "../registry"

const categories = ["discover", "officialTab", "communityTab", "combined"] as const
const shortcuts = ["weekly", "versionUpdates", "newest", "unread"] as const
const quickFilters = [
  "accessUpdates",
  "hasDocs",
  "widgets",
  "mac",
  "chinese",
] as const satisfies readonly Filter[]
const destinations = [...categories, ...shortcuts, ...quickFilters] as const
type Section = (typeof destinations)[number]
const symbols: Record<Section, string> = {
  discover: "sparkles",
  officialTab: "checkmark.seal.fill",
  communityTab: "person.2.fill",
  combined: "square.grid.2x2",
  weekly: "flame.fill",
  versionUpdates: "arrow.up.circle.fill",
  newest: "square.stack.3d.up.fill",
  unread: "bell.badge",
  accessUpdates: "hand.raised.fill",
  hasDocs: "book",
  widgets: "rectangle.3.group",
  mac: "desktopcomputer",
  chinese: "globe",
}
type NavigationProps = { page: Section; go: (next: Section, zoom?: ZoomSource) => void }
type LayoutProps = NavigationProps & { library: Library; catalog: Catalog }
type ContentProps = LayoutProps & BrowseProps & { width: number; query: string }

function NavMenu({ page, go, home, searching }: NavigationProps & { home: boolean; searching: boolean }) {
  return (
    <Menu
      menuStyle="borderlessButton"
      menuIndicator="hidden"
      label={
        <Image
          systemName={home ? (searching ? "magnifyingglass" : symbols[page]) : "sidebar.left"}
          accessibilityLabel={home ? t("nav") + " · " + t(searching ? "search" : page) : t("nav")}
          frame={{ width: 34, height: 34 }}
          {...glassSurface(17, true)}
        />
      }
    >
      {destinations.map((key) => (
        <Button
          key={key}
          title={t(key)}
          systemImage={key === page ? "checkmark" : symbols[key]}
          action={() => go(key)}
        />
      ))}
    </Menu>
  )
}

function Rail({ library: l, catalog, go, page }: LayoutProps) {
  const n = l.registry.scripts.length,
    official = catalog.officialCount
  function option(key: Section) {
    const active = key === page,
      count = key === "officialTab" ? official : key === "communityTab" ? n - official : null
    return (
      <Button key={key} buttonStyle="plain" action={() => go(key)}>
        <HStack
          spacing={9}
          padding={10}
          frame={full}
          foregroundStyle={active ? accent : "label"}
          background={active ? { style: selected, shape: roundedShape(12) } : undefined}
          contentShape="rect"
        >
          <Image systemName={symbols[key]} font={15} frame={{ width: 20 }} />
          <Text font={14} fontWeight="medium" lineLimit={2}>
            {t(key)}
          </Text>
          {count != null ? (
            <>
              <Spacer minLength={1} />
              <Text font="caption" foregroundStyle="secondaryLabel">
                {String(count)}
              </Text>
            </>
          ) : null}
        </HStack>
      </Button>
    )
  }
  return (
    <VStack
      spacing={10}
      padding={10}
      frame={{ maxHeight: "infinity" }}
      background={{ style: { light: "#F9F9FD", dark: "#191A27" }, shape: roundedShape(21) }}
    >
      <HStack spacing={10} padding={{ vertical: 14, horizontal: 5 }} frame={full}>
        <Image
          systemName="books.vertical.fill"
          foregroundStyle="white"
          font={23}
          frame={{ width: 42, height: 42 }}
          background={{ style: "#5856D6", shape: roundedShape(11) }}
        />
        <VStack alignment="leading" spacing={3}>
          <Text font="headline">{t("title")}</Text>
          <Text font="caption" foregroundStyle="secondaryLabel">
            {t("listed", { count: n })}
          </Text>
        </VStack>
      </HStack>
      <ScrollView>
        <VStack spacing={4} alignment="leading" frame={full}>
          {categories.map(option)}
          <Text font="caption" foregroundStyle="secondaryLabel" padding={9}>
            {t("quickLinks")}
          </Text>
          {shortcuts.map(option)}
          {option("accessUpdates")}
          <Divider />
          <Text font="caption" foregroundStyle="secondaryLabel" padding={9}>
            {t("byFilter")}
          </Text>
          {quickFilters.slice(1).map(option)}
        </VStack>
      </ScrollView>
      <Divider />
      <Button buttonStyle="plain" action={() => l.onSettingsChanged(true)}>
        <HStack padding={8} frame={full}>
          <Image systemName="gearshape" />
          <Text>{t("settingsTitle")}</Text>
        </HStack>
      </Button>
    </VStack>
  )
}

function Discover({ catalog, lang, width, onOpen, go, namespace }: ContentProps) {
  const browsing = { lang, onOpen, namespace },
    split = width >= 570
  function list(title: StringKey, items: RegistryEntry[], next: Section, order = catalog.options.order) {
    return (
      <VStack alignment="leading" spacing={8} frame={full}>
        <SectionTitle
          title={t(title)}
          zoom={zoomSource(namespace, "all/" + next)}
          action={(source) => go(next, source)}
        />
        <VStack spacing={8}>
          {items.slice(0, 4).map((entry) => (
            <ScriptRow
              key={entryKey(entry)}
              {...browsing}
              entry={entry}
              order={order}
              scope={"today/" + next}
            />
          ))}
          {!items.length ? (
            <Text padding={13} foregroundStyle="secondaryLabel">
              {t("noResults")}
            </Text>
          ) : null}
        </VStack>
      </VStack>
    )
  }
  const top = catalog.highlights.find((g) => g.title === "weekly")!
  const lists = (
    <>
      {list("sectionOfficial", catalog.filteredOfficial, "officialTab")}
      {list("communityTab", catalog.filteredCommunity, "communityTab")}
    </>
  )
  return (
    <VStack spacing={18} alignment="leading" frame={full}>
      <Carousel entries={catalog.featured} width={width} inset={gridPadding} {...browsing} />
      <CardContainer>
        <VStack spacing={18} alignment="leading" frame={full}>
          {split ? (
            <>
              {top.entries.length ? (
                <VStack spacing={9}>
                  <SectionTitle
                    title={t("weekly")}
                    subtitle={t("increment")}
                    zoom={zoomSource(namespace, "all/weekly")}
                    action={(source) => go("weekly", source)}
                  />
                  <HStack spacing={12}>
                    {top.entries.slice(0, 3).map((entry, i) => (
                      <TopCard key={entryKey(entry)} {...browsing} entry={entry} rank={i + 1} />
                    ))}
                  </HStack>
                </VStack>
              ) : null}
              <HStack alignment="top" spacing={16}>
                {lists}
              </HStack>
              {catalog.highlights.map((g) =>
                g.title !== "weekly" && g.entries.length ? (
                  <Fragment key={g.title}>{list(g.title, g.entries, g.title, g.order)}</Fragment>
                ) : null,
              )}
            </>
          ) : (
            <>
              <Highlights {...browsing} catalog={catalog} more={go} />
              {lists}
            </>
          )}
        </VStack>
      </CardContainer>
    </VStack>
  )
}

function Results(props: ContentProps) {
  const { catalog: c, page, query, namespace, lang, onOpen, width } = props
  const group = !query ? c.highlights.find((g) => g.title === page) : undefined
  const official = page === "officialTab",
    community = page === "communityTab"
  const entries =
    group?.entries ?? (official ? c.filteredOfficial : community ? c.filteredCommunity : c.filteredAll)
  const order = group?.order || c.options.order
  const cols = columnCount(width + gridPadding * 2)
  return (
    <LazyVStack alignment="leading" spacing={12} frame={full}>
      {!query && official ? <OfficialBanner /> : null}
      {!query && community ? (
        <CommunityBanner
          directory={props.library.repos.directory}
          namespace={namespace}
          open={props.library.repos.open}
        />
      ) : null}
      {group ? (
        <Text font="subheadline" foregroundStyle="secondaryLabel">
          {t("listed", { count: entries.length })}
        </Text>
      ) : (
        <CatalogControls catalog={c} count={entries.length} />
      )}
      {cols === 1 ? (
        <Rows
          lang={lang}
          onOpen={onOpen}
          entries={entries}
          order={order}
          search={!!query}
          namespace={namespace}
          rank={group?.title === "weekly"}
        />
      ) : !entries.length ? (
        <Text foregroundStyle="secondaryLabel">{t("noResults")}</Text>
      ) : (
        <WindowedGrid
          key={JSON.stringify([cols, query, c.options, order])}
          lang={lang}
          onOpen={onOpen}
          entries={entries}
          order={order}
          columns={cols}
          search={!!query}
          ranked={group?.title === "weekly"}
          namespace={namespace}
        />
      )}
    </LazyVStack>
  )
}

function BrowserPage({
  children,
  destination,
  zoom,
  header,
  footer,
}: {
  children: VirtualNode
  destination?: CommonViewProps["navigationDestination"]
  zoom?: ZoomSource
  header: VirtualNode
  footer?: VirtualNode
}) {
  return (
    <VStack
      spacing={10}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
      navigationTransition={zoomTransition(zoom)}
      navigationTitle={isMac ? t("title") : undefined}
      navigationContainerBackground="clear"
      navigationBarVisibility={isMac ? undefined : "hidden"}
    >
      {header}
      <ScrollView
        scrollContentBackground="hidden"
        defaultScrollAnchor="top"
        navigationDestination={destination}
      >
        <LazyVStack alignment="leading" spacing={14} padding={gridPadding}>
          {children}
        </LazyVStack>
      </ScrollView>
      {footer}
    </VStack>
  )
}

type Route = { page: Section; fromToday: boolean; zoom?: ZoomSource }

export function MacLibraryView({
  library: l,
  width,
  namespace,
}: {
  library: Library
  width: number
  namespace?: NamespaceID
}) {
  const [{ page, fromToday, zoom }, setRoute] = useState<Route>({
    page: l.repos.path ? "communityTab" : "discover",
    fromToday: false,
  })
  const [detailZoom, setDetailZoom] = useState<ZoomSource | undefined>(undefined)
  const search = useDebouncedQuery()
  const { field, query } = search
  const catalog = useCatalog(l.registry.scripts, l.lang, query, !!l.selectedEntry)
  const open = useOpen(catalog.visit, (entry, source) => {
    if (!isMac) setDetailZoom(source)
    l.onOpen(entry)
  })
  const sidebar = isMac && width >= 755 ? 202 : 0
  const browser = width - sidebar
  const slim = browser < 510
  const quickFilter = quickFilters.find((key) => key === page)
  function go(next: Section) {
    if (l.repos.path) l.repos.close()
    if (field.value) field.setValue("")
    const choice = quickFilters.find((k) => k === next)
    if (choice) catalog.update({ order: catalog.options.order, filters: [choice] })
    else if (
      quickFilter &&
      catalog.options.filters.length === 1 &&
      catalog.options.filters[0] === quickFilter
    ) {
      catalog.update({ ...catalog.options, filters: [] })
    }
    setRoute({ page: next, fromToday: false })
  }
  const content = {
    library: l,
    lang: l.lang,
    catalog,
    go,
    page,
    query,
    onOpen: open,
    namespace,
    width: browser - 2 * gridPadding,
  }
  // On Mac, "See All" and the sidebar select the same pane. A native push
  // would leave a second back button and cover subsequent sidebar selections.
  const pushResults = !isMac && fromToday
  const atHome = pushResults || (page === "discover" && !query)
  const resultsKey = query ? "query-" + query : page
  const name = query
    ? t("search")
    : quickFilter && !catalog.options.filters.includes(quickFilter)
      ? t("combined")
      : t(page)
  const repoPane = isMac && page === "communityTab" && !!l.repos.path
  const input = repoPane ? null : (
    <SearchBar search={search} prompt={t("searchPrompt")} headerWidth={slim ? "infinity" : 310} />
  )
  function header(back: boolean) {
    const showDiscover = !back && fromToday
    const repoTitle = t(l.repos.selected ? "repoDetails" : "communityRepos")
    return (
      <VStack spacing={10}>
        <HStack spacing={8} padding={{ horizontal: gridPadding, top: 14 }}>
          {back ? (
            <IconButton
              title={
                repoPane
                  ? t(l.repos.selected ? "communityRepos" : "communityTab")
                  : t(isMac ? "discover" : "todayTab")
              }
              symbol="chevron.left"
              action={repoPane ? l.repos.back : () => go("discover")}
            />
          ) : l.onDismiss ? (
            <IconButton title={t("close")} symbol="xmark" action={l.onDismiss} />
          ) : null}
          {!sidebar ? (
            <NavMenu
              page={showDiscover ? "discover" : page}
              go={go}
              home={!isMac && !l.onDismiss}
              searching={!!query}
            />
          ) : null}
          <Text font={slim ? 19 : 24} fontWeight="bold" lineLimit={1} minScaleFactor={0.7}>
            {repoPane ? repoTitle : showDiscover ? t("discover") : name}
          </Text>
          <Spacer minLength={1} />
          {!slim ? input : null}
          {l.busy ? (
            <ProgressView />
          ) : (
            <IconButton symbol="arrow.clockwise" title={t("refresh")} action={l.onRefresh} />
          )}
          {!sidebar ? (
            <IconButton
              symbol="gearshape"
              title={t("settingsTitle")}
              action={() => l.onSettingsChanged(true)}
            />
          ) : null}
        </HStack>
        {slim && input ? <VStack padding={{ horizontal: gridPadding }}>{input}</VStack> : null}
        {l.error ? (
          <Text font="footnote" foregroundStyle="systemOrange">
            {t("loadFailedTitle") + " · " + l.error}
          </Text>
        ) : null}
      </VStack>
    )
  }
  const footer =
    !isMac && l.onDismiss ? (
      <HStack padding={5} {...glassSurface(30)}>
        {categories.slice(0, 3).map((key) => (
          <Button key={key} buttonStyle="plain" action={() => go(key)}>
            <VStack
              spacing={3}
              padding={{ vertical: 6 }}
              frame={{ maxWidth: "infinity" }}
              background={page === key ? { style: selected, shape: "capsule" } : undefined}
              foregroundStyle={page === key ? accent : "label"}
            >
              <Image systemName={symbols[key]} font={16} />
              <Text font="caption">{t(key === "discover" ? "todayTab" : key)}</Text>
            </VStack>
          </Button>
        ))}
      </HStack>
    ) : undefined
  const entry = l.selectedEntry
  const detail: CommonViewProps["navigationDestination"] = isMac
    ? undefined
    : {
        isPresented: !!entry,
        onChanged: (visible) => {
          if (!visible) l.onCloseDetail()
        },
        content: entry ? (
          <ScriptDetail
            key={entryKey(entry)}
            entry={entry}
            lang={l.lang}
            asOf={l.registry.generatedAt}
            wide={browser >= 755}
            zoom={detailZoom}
            onClose={l.onCloseDetail}
          />
        ) : (
          <EmptyView />
        ),
      }
  const results = () => (
    <CardContainer>
      <Results {...content} />
    </CardContainer>
  )
  const repositoryProps = {
    repos: l.repos,
    width: browser,
    lang: l.lang,
    seen: catalog.seen,
    onOpen: open,
    namespace,
    detail,
  }
  const resultsDestination =
    !isMac && page === "communityTab" ? communityDestination(repositoryProps) : detail
  const destination: CommonViewProps["navigationDestination"] = pushResults
    ? {
        isPresented: true,
        onChanged: (visible) => {
          if (!visible) go("discover")
        },
        content: (
          <BrowserPage
            key={resultsKey}
            header={header(true)}
            footer={footer}
            zoom={zoom}
            destination={resultsDestination}
          >
            {results()}
          </BrowserPage>
        ),
      }
    : resultsDestination
  return (
    <ZStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      sheet={[
        {
          isPresented: l.showSettings,
          onChanged: l.onSettingsChanged,
          content: l.showSettings ? <SettingsSheet library={l} /> : <EmptyView />,
        },
        {
          isPresented: isMac && !!entry,
          onChanged: (visible) => {
            if (!visible && isMac) l.onCloseDetail()
          },
          content:
            isMac && entry ? (
              <MacDetailSheet
                key={entryKey(entry)}
                entry={entry}
                lang={l.lang}
                asOf={l.registry.generatedAt}
                onClose={l.onCloseDetail}
              />
            ) : (
              <EmptyView />
            ),
        },
      ]}
    >
      <PageBackground />
      <HStack spacing={0} alignment="top" frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        {sidebar ? (
          <VStack padding={9} frame={{ width: sidebar }}>
            <Rail {...content} />
          </VStack>
        ) : null}

        <NavigationStack>
          {repoPane ? (
            <VStack
              spacing={10}
              frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
              navigationTitle={t("title")}
              navigationContainerBackground="clear"
            >
              {header(true)}
              <RepositoryBrowser {...repositoryProps} />
            </VStack>
          ) : (
            <BrowserPage
              key={atHome ? "discover" : resultsKey}
              header={header(isMac && fromToday)}
              footer={footer}
              destination={destination}
            >
              {atHome ? (
                <Discover
                  {...content}
                  go={(next, source) => setRoute({ page: next, fromToday: true, zoom: source })}
                />
              ) : (
                results()
              )}
            </BrowserPage>
          )}
        </NavigationStack>
      </HStack>
    </ZStack>
  )
}
