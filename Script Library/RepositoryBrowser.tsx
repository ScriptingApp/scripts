import {
  Button,
  Divider,
  HStack,
  LazyVStack,
  Menu,
  ScrollView,
  Spacer,
  Text,
  VStack,
  useMemo,
  useState,
  type CommonViewProps,
  type RefObject,
  type VStackProps,
} from "scripting"
import { Rows, SearchBar } from "./Browse"
import { CardContainer, type BrowseProps } from "./Cards"
import { availableOrders, select, type Options, type Seen } from "./catalog"
import { CatalogControls, useRowWindow, useSearchResults } from "./CatalogView"
import { t } from "./i18n"
import { columnCount } from "./mac/gridWindow"
import { WindowedGrid } from "./mac/WindowedGrid"
import { PageBackground } from "./PageBackground"
import { isMac } from "./platform"
import {
  repoFilters,
  repoOrders,
  selectRepositories,
  type CommunityRepo,
  type RepoFilter,
  type RepoOrder,
} from "./repositories"
import { RepositoryHeader, RepositoryRow, repoCount, scriptCount } from "./RepositoryCards"
import { useDebouncedQuery } from "./search"
import { full } from "./theme"
import type { Library } from "./useLibrary"
import { zoomTransition, type ZoomSource } from "./zoom"

type Destination = CommonViewProps["navigationDestination"]
type BrowserProps = BrowseProps & {
  repos: Library["repos"]
  width: number
  seen: Seen
  detail?: Destination
  detailPresented?: RefObject<boolean>
}

function RepoPage({
  title,
  zoom,
  destination,
  children,
}: {
  title: string
  zoom?: ZoomSource
  destination?: Destination
  children: VStackProps["children"]
}) {
  return (
    <ScrollView
      defaultScrollAnchor="top"
      navigationTitle={isMac ? undefined : title}
      navigationBarTitleDisplayMode={isMac ? undefined : "inline"}
      navigationBarVisibility={isMac ? undefined : "visible"}
      toolbarBackgroundVisibility={isMac ? undefined : { visibility: "hidden", bars: ["navigationBar"] }}
      navigationContainerBackground={isMac ? "clear" : <PageBackground />}
      scrollContentBackground="hidden"
      navigationTransition={zoomTransition(zoom)}
      navigationDestination={destination}
    >
      <VStack
        spacing={14}
        alignment="leading"
        frame={full}
        padding={{ horizontal: isMac ? 16 : 20, top: isMac ? 16 : 6, bottom: 30 }}
      >
        {children}
      </VStack>
    </ScrollView>
  )
}

function RepositoryDetails({
  repo,
  width,
  lang,
  onOpen,
  namespace,
  seen,
  repos,
  detail,
  detailPresented,
}: BrowserProps & {
  repo: CommunityRepo
}) {
  const search = useDebouncedQuery()
  const [options, update] = useState<Options>({ order: "recent", filters: [] })
  const orders = useMemo(() => availableOrders(repo.entries).filter((o) => o !== "stars"), [repo.entries])
  const order = orders.find((item) => item === options.order) ?? "recent"
  const visits = options.filters.includes("unread") ? seen : undefined
  const selected = useMemo(
    () => select(repo.entries, { order, filters: options.filters }, visits),
    [repo.entries, order, options.filters, visits],
  )
  const entries = useSearchResults(selected, lang, search.query)
  const columns = width >= 755 ? columnCount(width - (isMac ? 0 : 8)) : 1
  const row = {
    entries,
    lang,
    namespace,
    onOpen,
    order,
    scope: "scripts/" + repo.key,
    search: !!search.query,
  }
  return (
    <RepoPage title={t("repoDetails")} zoom={repos.path?.selected?.zoom} destination={detail}>
      <RepositoryHeader repo={repo} wide={width >= 700} />
      <HStack spacing={10}>
        <Text font="title3" fontWeight="bold">
          {t("combined")}
        </Text>
        <Spacer />
        <Text font="subheadline" foregroundStyle="secondaryLabel">
          {scriptCount(repo.entries.length)}
        </Text>
      </HStack>
      <SearchBar search={search} prompt={t("searchPrompt")} />
      <CatalogControls count={entries.length} catalog={{ orders, options: { ...options, order }, update }} />
      <CardContainer>
        {columns === 1 || !entries.length ? (
          <Rows {...row} />
        ) : (
          <WindowedGrid
            key={JSON.stringify([columns, search.query, options])}
            columns={columns}
            detailPresented={detailPresented}
            {...row}
          />
        )}
      </CardContainer>
    </RepoPage>
  )
}

function DirectoryRows({
  entries,
  width,
  namespace,
  repos,
  newest,
}: Pick<BrowserProps, "width" | "repos" | "namespace"> & {
  entries: CommunityRepo[]
  newest: boolean
}) {
  const { rows, moreButton } = useRowWindow(entries, 10)
  if (!entries.length) return <Text foregroundStyle="secondaryLabel">{t("noRepos")}</Text>
  return (
    <CardContainer>
      <LazyVStack spacing={10}>
        {rows.map((repo) => (
          <RepositoryRow
            key={repo.key}
            repo={repo}
            newest={newest}
            wide={width >= 620}
            namespace={namespace}
            open={repos.select}
          />
        ))}
        {moreButton}
      </LazyVStack>
    </CardContainer>
  )
}

export function RepositoryBrowser(props: BrowserProps) {
  const { repos, width, namespace } = props
  const { directory, path, selected } = repos
  const search = useDebouncedQuery()
  const [order, setOrder] = useState<RepoOrder>("mostStars")
  const [filters, setFilters] = useState<RepoFilter[]>([])
  const entries = useMemo(
    () => selectRepositories(directory.all, search.query, order, filters),
    [directory, search.query, order, filters],
  )
  const profile = selected ? <RepositoryDetails key={selected.key} {...props} repo={selected} /> : undefined

  // Mac uses the existing content pane. Keep directory search and sort alive behind the profile.
  if (isMac && profile) return profile
  const destination: Destination = profile
    ? {
        isPresented: true,
        content: profile,
        onChanged: (visible) => {
          if (!visible) repos.back()
        },
      }
    : undefined
  return (
    <RepoPage title={t("communityRepos")} zoom={path?.zoom} destination={destination}>
      <SearchBar search={search} prompt={t("repoSearch")} />
      <HStack spacing={8} frame={full}>
        <Menu title={t(order)} systemImage="arrow.up.arrow.down">
          {repoOrders.map((o) => (
            <Button
              key={o}
              title={t(o)}
              systemImage={order === o ? "checkmark" : undefined}
              action={() => setOrder(o)}
            />
          ))}
        </Menu>
        <Spacer minLength={0} />
        <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.8}>
          {width < 445 ? String(entries.length) : repoCount(entries.length)}
        </Text>
        <Menu
          title={t("filter")}
          systemImage={
            filters.length ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle"
          }
        >
          {repoFilters.map((f) => (
            <Button
              key={f}
              title={t(f)}
              systemImage={filters.includes(f) ? "checkmark" : undefined}
              action={() =>
                setFilters((prev) => (prev.includes(f) ? prev.filter((v) => v !== f) : [...prev, f]))
              }
            />
          ))}
          <Divider />
          <Button title={t("reset")} action={() => setFilters([])} />
        </Menu>
      </HStack>
      {filters.length ? (
        <Text font="caption" foregroundStyle="secondaryLabel">
          {filters.map((f) => t(f)).join(" · ")}
        </Text>
      ) : null}
      <DirectoryRows
        newest={order === "newest"}
        repos={repos}
        entries={entries}
        width={width}
        namespace={namespace}
      />
    </RepoPage>
  )
}

// Attach the detail to the deepest visible list only. Returning from a script keeps the repository open.
export function communityDestination(props: BrowserProps): Destination {
  return props.repos.path
    ? {
        isPresented: true,
        onChanged: (visible) => {
          if (!visible) props.repos.close()
        },
        content: <RepositoryBrowser {...props} />,
      }
    : props.detail
}
