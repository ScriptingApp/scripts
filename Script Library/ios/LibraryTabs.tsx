import type { Order } from "../catalog";
import { ActivityLine, CatalogControls, useCatalog, useRowWindow, useSearchResults } from "../CatalogView";
import {
  Button,
  Device,
  EmptyView,
  HStack,
  Image,
  LazyVStack,
  NavigationStack,
  ProgressView,
  Rectangle,
  ScrollView,
  Spacer,
  Tab,
  TabView,
  Text,
  VStack,
  ZStack,
  useEffect,
  useObservable,
  useState,
  type Color,
  type VStackProps,
} from "scripting";

import {
  displayName,
  displaySummary,
  iconColor,
  iconSymbol,
  type Registry,
  type RegistryEntry,
} from "../registry";
import { formatDateTime, formatSize, t, type Lang } from "../i18n";
import {
  PAGE_BACKGROUND,
  glassSurface,
  roundedShape,
  scriptTintGradient,
  featuredTintGradient,
  supportsLiquidGlass,
} from "../theme";
import { ScriptDetail, SettingsSheet } from "../components";
import type { AppSettings, LanguagePreference } from "../settings";
import { useDebouncedQuery } from "../search";

const pageHorizontalPadding = 20;

type IOSLibraryTabsProps = {
  registry: Registry;
  lang: Lang;
  onOpen: (entry: RegistryEntry) => void;
  selectedEntry: RegistryEntry | null;
  onCloseDetail: () => void;
  onDismiss: () => void;
  busy: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  settings: AppSettings;
  showSettings: boolean;
  onSettingsChanged: (value: boolean) => void;
  onLanguageChange: (preference: LanguagePreference) => void;
};

function ScriptIcon(props: { entry: RegistryEntry; size?: number }) {
  const size = props.size ?? 58;
  return (
    <HStack
      alignment="center"
      spacing={0}
      frame={{ width: size, height: size }}
      background={{
        style: iconColor(props.entry) as unknown as Color,
        shape: roundedShape(Math.round(size * 0.27)),
      }}
      clipShape={roundedShape(Math.round(size * 0.27))}
    >
      <Image
        systemName={iconSymbol(props.entry)}
        font={Math.round(size * 0.44)}
        foregroundStyle="white"
      />
    </HStack>
  );
}

function TrustMark(props: { entry: RegistryEntry; compact?: boolean }) {
  const official = props.entry.trust === "official";
  const tint = official ? "systemBlue" : "systemOrange";
  return (
    <HStack
      spacing={0}
      padding={props.compact ? 6 : 7}
      background={{
        style: official
          ? ("rgba(0, 122, 255, 0.20)" as unknown as Color)
          : ("rgba(255, 149, 0, 0.20)" as unknown as Color),
        shape: "capsule",
      }}
      accessibilityLabel={official ? t("officialTab") : t("communityTab")}
    >
      <Image
        systemName={official ? "checkmark.seal.fill" : "person.2.fill"}
        font={props.compact ? 13 : 12}
        foregroundStyle={tint}
      />
    </HStack>
  );
}

function FeatureCard(props: {
  entry: RegistryEntry;
  lang: Lang;
  onOpen: (entry: RegistryEntry) => void;
}) {
  const containerWidth = Device.sceneBounds?.width ?? Device.screen.width;
  // Leave a sliver of the next card visible beyond the 12pt gap.
  const cardWidth = Math.max(248, Math.min(520, containerWidth - 68));
  const summary = displaySummary(props.entry, props.lang);
  const capabilities = props.entry.capabilities || [];
  const permissions = props.entry.permissions || [];
  return (
    <Button
      action={() => props.onOpen(props.entry)}
      buttonStyle="plain"
      frame={{ width: cardWidth, height: 400, alignment: "leading" }}
      fixedSize={{ horizontal: true, vertical: false }}
      accessibilityLabel={displayName(props.entry, props.lang)}
    >
      <VStack
        alignment="leading"
        spacing={14}
        padding={20}
        frame={{ width: cardWidth, height: 400, alignment: "leading" }}
        background={{
          style: featuredTintGradient(iconColor(props.entry)),
          shape: roundedShape(26),
        }}
        clipShape={roundedShape(26)}
      >
        <HStack spacing={14} alignment="top">
          <ScriptIcon entry={props.entry} size={70} />
          <VStack
            alignment="leading"
            spacing={5}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            <Text font="title3" fontWeight="bold" lineLimit={3}>
              {displayName(props.entry, props.lang)}
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {props.entry.author?.name ?? t("communityFallback")}
            </Text>
          </VStack>
          <TrustMark entry={props.entry} compact />
        </HStack>
        {summary ? (
          <Text
            font="body"
            foregroundStyle="secondaryLabel"
            lineLimit={8}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            {summary}
          </Text>
        ) : null}
        {capabilities.length > 0 ? (
          <Text
            font="caption"
            foregroundStyle="secondaryLabel"
            lineLimit={3}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            {t("capabilities") + " · " + capabilities.join(" · ")}
          </Text>
        ) : null}
        {permissions.length > 0 ? (
          <Text
            font="caption"
            foregroundStyle="secondaryLabel"
            lineLimit={3}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            {t("permissions") + " · " + permissions.join(" · ")}
          </Text>
        ) : null}
        <HStack
          spacing={10}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
        >
          {props.entry.version && props.entry.versionSource !== "fallback" ? (
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {"v" + props.entry.version}
            </Text>
          ) : null}
          {props.entry.package?.size || props.entry.packageSize ? (
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {formatSize(props.entry.package?.size || props.entry.packageSize)}
            </Text>
          ) : null}
          {typeof props.entry.repoStars === "number" ? (
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {"★ " + String(props.entry.repoStars)}
            </Text>
          ) : null}
        </HStack>
        {props.entry.updatedAt ? (
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
            {t("updated") + " · " + formatDateTime(props.entry.updatedAt)}
          </Text>
        ) : null}
        {props.entry.repo ? (
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
            {"GitHub · " + props.entry.repo}
          </Text>
        ) : null}
        <Spacer />
        <Text
          font="caption"
          foregroundStyle="label"
          fontWeight="semibold"
          padding={{ top: 4 }}
        >
          {t("details")}
        </Text>
      </VStack>
    </Button>
  );
}

function SummaryCard(props: {
  title: string;
  subtitle: string;
  count: number;
  symbol: string;
  tint: string;
}) {
  return (
    <VStack
      alignment="leading"
      spacing={8}
      padding={18}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      {...glassSurface(20, false)}
    >
      <HStack spacing={10} alignment="top">
        <Image
          systemName={props.symbol}
          font={21}
          foregroundStyle={props.tint as unknown as Color}
        />
        <VStack
          alignment="leading"
          spacing={4}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
        >
          <Text
            font="title3"
            fontWeight="bold"
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            multilineTextAlignment="leading"
          >
            {props.title}
          </Text>
          <Text
            font="subheadline"
            foregroundStyle="secondaryLabel"
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            multilineTextAlignment="leading"
          >
            {props.subtitle}
          </Text>
        </VStack>
        <Text
          font="caption"
          fontWeight="semibold"
          foregroundStyle={props.tint as unknown as Color}
          padding={{ horizontal: 8, vertical: 4 }}
          background={{
            style: "rgba(255,255,255,0.12)" as unknown as Color,
            shape: "capsule",
          }}
        >
          {String(props.count)}
        </Text>
      </HStack>
    </VStack>
  );
}

function ScriptRow(props: {
  order?: Order;
  entry: RegistryEntry;
  lang: Lang;
  onOpen: (entry: RegistryEntry) => void;
}) {
  const summary = displaySummary(props.entry, props.lang);
  return (
    <Button
      action={() => props.onOpen(props.entry)}
      buttonStyle="plain"
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      accessibilityLabel={displayName(props.entry, props.lang)}
    >
      <HStack
        spacing={12}
        padding={{ horizontal: 14, vertical: 13 }}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
        background={{
          style: scriptTintGradient(iconColor(props.entry)),
          shape: roundedShape(19),
        }}
        clipShape={roundedShape(19)}
      >
        <ScriptIcon entry={props.entry} size={56} />
        <VStack
          alignment="leading"
          spacing={4}
          frame={{ maxWidth: "infinity", alignment: "leading" }}
        >
          <Text font="body" fontWeight="semibold" lineLimit={1}>
            {displayName(props.entry, props.lang)}
          </Text>
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={2}>
            {summary || props.entry.author?.name || t("communityFallback")}
          </Text>
          <ActivityLine entry={props.entry} order={props.order} />
        </VStack>
        <VStack
          alignment="trailing"
          spacing={9}
          frame={{ width: 34, height: 64, alignment: "topTrailing" }}
        >
          <TrustMark entry={props.entry} />
          <Spacer />
          <Image
            systemName="chevron.right"
            font={12}
            foregroundStyle="tertiaryLabel"
          />
        </VStack>
      </HStack>
    </Button>
  );
}

function ScriptRows(props: {
  batch?: number;
  entries: RegistryEntry[];
  order: Order;
  lang: Lang;
  onOpen: (entry: RegistryEntry) => void;
}) {
  const { rows, more } = useRowWindow(props.entries, props.batch);
  return (
    <LazyVStack spacing={10}>
      {rows.map(entry => (
        <ScriptRow key={entry.id || entry.slug} entry={entry} order={props.order}
          lang={props.lang} onOpen={props.onOpen} />
      ))}
      {more ? <Button key={"next-" + rows.length} title={t("showMore")} onAppear={more} action={more} /> : null}
    </LazyVStack>
  );
}

type DetailPath = {
  readonly value: boolean;
  setValue: (value: boolean) => void;
};

type PageProps = {
  title: string;
  selectedEntry: RegistryEntry | null;
  detailPath: DetailPath;
  lang: Lang;
  onCloseDetail: () => void;
  onDismiss: () => void;
  busy: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onSettingsChanged: (value: boolean) => void;
};

function Page(props: PageProps & { searchField?: Observable<string>; children: VStackProps["children"] }) {
  return (
    <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <Rectangle
        fill={PAGE_BACKGROUND}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        ignoresSafeArea={{ regions: "container", edges: "all" }}
        allowsHitTesting={false}
        accessibilityHidden
      />
      <NavigationStack>
        <ScrollView
          searchable={props.searchField ? {
            value: props.searchField,
            placement: supportsLiquidGlass ? "automatic" : "navigationBarDrawer",
            prompt: t("searchPrompt"),
          } : undefined}
          navigationTitle={props.title}
          navigationBarTitleDisplayMode="inline"
          toolbarBackgroundVisibility={{
            visibility: "hidden",
            bars: ["navigationBar"],
          }}
          toolbar={props.detailPath.value ? undefined : {
            topBarLeading: (
              <Button
                title=""
                systemImage="xmark"
                accessibilityLabel={t("close")}
                action={props.onDismiss}
              />
            ),
            topBarTrailing: (
              <HStack spacing={8}>
                <Button
                  title=""
                  systemImage="gearshape"
                  accessibilityLabel={t("settingsTitle")}
                  action={() => props.onSettingsChanged(true)}
                />
                {props.busy ? (
                  <ProgressView />
                ) : (
                  <Button
                    title=""
                    systemImage="arrow.clockwise"
                    accessibilityLabel={t("refresh")}
                    action={() => {
                      void props.onRefresh();
                    }}
                  />
                )}
              </HStack>
            ),
          }}
          navigationDestination={{
            content: props.selectedEntry ? (
              <ScriptDetail
                entry={props.selectedEntry}
                lang={props.lang}
                onClose={props.onCloseDetail}
              />
            ) : (
              <EmptyView />
            ),
            isPresented: props.detailPath.value,
            onChanged: (value: boolean) => {
              props.detailPath.setValue(value);
              if (!value) props.onCloseDetail();
            },
          }}
        >
          <VStack
            alignment="leading"
            spacing={16}
            padding={{ horizontal: pageHorizontalPadding, top: 16, bottom: 26 }}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            {props.error ? (
              <Text font="footnote" foregroundStyle="systemOrange">
                {t("loadFailedTitle") + " · " + t("loadFailedHint")}
              </Text>
            ) : null}
            <>{props.children}</>
          </VStack>
        </ScrollView>
      </NavigationStack>
    </ZStack>
  );
}

// Keep typing and clearing local to this tab. Other tabs retain their rows and scroll positions.
function SearchPage({ catalog, onOpen, ...page }: PageProps & {
  catalog: ReturnType<typeof useCatalog>;
  onOpen: (entry: RegistryEntry) => void;
}) {
  const { field, query } = useDebouncedQuery();
  const results = useSearchResults(catalog.filteredAll, page.lang, query);
  const [browse, setBrowse] = useState(false);
  // Clearing a later search must not restore a fully expanded browse list.
  useEffect(() => {
    if (query && browse) setBrowse(false);
  }, [query, browse]);
  const showResults = !!query || browse || catalog.options.filters.length > 0;
  return (
    <Page {...page} searchField={field}>
      <Text font="title2" fontWeight="bold">{t("searchPrompt")}</Text>
      <Text foregroundStyle="secondaryLabel">{t("searchScopeHint")}</Text>
      <CatalogControls catalog={catalog} count={results.length} />
      {!showResults ? (
        <Button title={t("browseAll")} action={() => setBrowse(true)} />
      ) : results.length ? (
        <ScriptRows entries={results} order={catalog.options.order} lang={page.lang}
          batch={10} onOpen={onOpen} />
      ) : (
        <Text foregroundStyle="secondaryLabel">{t("noResults")}</Text>
      )}
    </Page>
  );
}

export function IOSLibraryTabs(props: IOSLibraryTabsProps) {
  const tab = useObservable<number>(0);
  const todayDetailPath = useObservable<boolean>(false);
  const officialDetailPath = useObservable<boolean>(false);
  const communityDetailPath = useObservable<boolean>(false);
  const searchDetailPath = useObservable<boolean>(false);
  const [detailTab, setDetailTab] = useState<number | null>(null);
  const scripts = props.registry.scripts;
  const catalog = useCatalog(scripts, props.lang);
  const { filteredOfficial, filteredCommunity, officialCount, featured, highlights } = catalog;

  function closeOtherDetailPaths(tabIndex: number) {
    if (tabIndex !== 0) todayDetailPath.setValue(false);
    if (tabIndex !== 1) officialDetailPath.setValue(false);
    if (tabIndex !== 2) communityDetailPath.setValue(false);
    if (tabIndex !== 3) searchDetailPath.setValue(false);
  }

  function openEntry(entry: RegistryEntry, tabIndex: number) {
    closeOtherDetailPaths(tabIndex);
    setDetailTab(tabIndex);
    catalog.visit(entry);
    props.onOpen(entry);
    if (tabIndex === 0) todayDetailPath.setValue(true);
    if (tabIndex === 1) officialDetailPath.setValue(true);
    if (tabIndex === 2) communityDetailPath.setValue(true);
    if (tabIndex === 3) searchDetailPath.setValue(true);
  }

  function closeDetail() {
    setDetailTab(null);
    todayDetailPath.setValue(false);
    officialDetailPath.setValue(false);
    communityDetailPath.setValue(false);
    searchDetailPath.setValue(false);
    props.onCloseDetail();
  }

  return (
    <ZStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      sheet={{
        isPresented: props.showSettings,
        onChanged: props.onSettingsChanged,
        content: props.showSettings ? (
          <SettingsSheet
            settings={props.settings}
            onLanguageChange={props.onLanguageChange}
            onClose={() => props.onSettingsChanged(false)}
          />
        ) : <EmptyView />,
      }}
    >
      <TabView
        selection={tab}
        tint="systemBlue"
        tabViewStyle="sidebarAdaptable"
        tabBarMinimizeBehavior={supportsLiquidGlass ? "onScrollDown" : "never"}
        tabViewSearchActivation={supportsLiquidGlass ? "searchTabSelection" : undefined}
      >
      <Tab title={t("todayTab")} systemImage="sparkles" value={0}>
        <Page
          title={t("title")}
          selectedEntry={detailTab === 0 ? props.selectedEntry : null}
          detailPath={todayDetailPath}
          lang={props.lang}
          onCloseDetail={closeDetail}
          onDismiss={props.onDismiss}
          busy={props.busy}
          error={props.error}
          onRefresh={props.onRefresh}
          onSettingsChanged={props.onSettingsChanged}
        >
          <Text font="largeTitle" fontWeight="bold" lineLimit={2}>
            {t("heroHeadline")}
          </Text>
          <Text font="subheadline" foregroundStyle="secondaryLabel">
            {t("heroSubtitle", { count: props.registry.scripts.length })}
          </Text>
          <HStack
            spacing={0}
            padding={{ horizontal: 10, vertical: 12 }}
            {...glassSurface(18, false)}
          >
            <VStack alignment="leading" frame={{ maxWidth: "infinity" }}>
              <Text font="caption" foregroundStyle="secondaryLabel">
                {t("statsAll")}
              </Text>
              <Text font="title2" fontWeight="bold">
                {String(props.registry.scripts.length)}
              </Text>
            </VStack>
            <VStack alignment="leading" frame={{ maxWidth: "infinity" }}>
              <Text font="caption" foregroundStyle="secondaryLabel">
                {t("statsOfficial")}
              </Text>
              <Text font="title2" fontWeight="bold">
                {String(officialCount)}
              </Text>
            </VStack>
            <VStack alignment="leading" frame={{ maxWidth: "infinity" }}>
              <Text font="caption" foregroundStyle="secondaryLabel">
                {t("statsThirdParty")}
              </Text>
              <Text font="title2" fontWeight="bold">
                {String(scripts.length - officialCount)}
              </Text>
            </VStack>
          </HStack>
          <HStack spacing={10} padding={{ top: 10 }}>
            <Text font="title3" fontWeight="bold">{t("featuredSection")}</Text>
            <Spacer />
            {featured.length > 1 ? (
              <HStack spacing={4} foregroundStyle="secondaryLabel">
                <Text font="caption" lineLimit={1}>{t("swipeMore")}</Text>
                <Image systemName="chevron.right" font="caption2" accessibilityHidden />
              </HStack>
            ) : null}
          </HStack>
          {/* Extend the viewport to both edges while keeping snapped cards aligned with the title. */}
          <ScrollView
            axes="horizontal"
            scrollIndicator="hidden"
            scrollTargetBehavior="viewAligned"
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            padding={{ horizontal: -pageHorizontalPadding }}
            contentMargins={{
              edges: "horizontal",
              insets: pageHorizontalPadding,
              placement: "scrollContent",
            }}
          >
            <HStack spacing={12} scrollTargetLayout>
              {featured.map((entry) => (
                <FeatureCard
                  key={entry.id || entry.slug}
                  entry={entry}
                  lang={props.lang}
                  onOpen={(entry) => openEntry(entry, 0)}
                />
              ))}
            </HStack>
          </ScrollView>
          {highlights.map(group => group.entries.length ? (
            <VStack key={group.title} alignment="leading" spacing={10}>
              <Text font="title3" fontWeight="bold">{t(group.title)}</Text>
              {group.entries.map(entry => (
                <ScriptRow key={entry.id || entry.slug} entry={entry} order={group.order}
                  lang={props.lang} onOpen={entry => openEntry(entry, 0)} />
              ))}
            </VStack>
          ) : null)}
        </Page>
      </Tab>
      <Tab title={t("officialTab")} systemImage="checkmark.seal.fill" value={1}>
        <Page
          title={t("sectionOfficial")}
          selectedEntry={detailTab === 1 ? props.selectedEntry : null}
          detailPath={officialDetailPath}
          lang={props.lang}
          onCloseDetail={closeDetail}
          onDismiss={props.onDismiss}
          busy={props.busy}
          error={props.error}
          onRefresh={props.onRefresh}
          onSettingsChanged={props.onSettingsChanged}
        >
          <SummaryCard
            title={t("sectionOfficial")}
            subtitle={t("officialFooter")}
            count={filteredOfficial.length}
            symbol="checkmark.seal.fill"
            tint="systemBlue"
          />
          <Text font="title3" fontWeight="bold">
            {t("sectionOfficial")}
          </Text>
          <CatalogControls catalog={catalog} count={filteredOfficial.length} />
          {!filteredOfficial.length ? <Text foregroundStyle="secondaryLabel">{t("noResults")}</Text> : null}
          <ScriptRows entries={filteredOfficial} order={catalog.options.order} lang={props.lang}
            onOpen={entry => openEntry(entry, 1)} />
        </Page>
      </Tab>
      <Tab title={t("communityTab")} systemImage="person.2.fill" value={2}>
        <Page
          title={t("sectionUnverified")}
          selectedEntry={detailTab === 2 ? props.selectedEntry : null}
          detailPath={communityDetailPath}
          lang={props.lang}
          onCloseDetail={closeDetail}
          onDismiss={props.onDismiss}
          busy={props.busy}
          error={props.error}
          onRefresh={props.onRefresh}
          onSettingsChanged={props.onSettingsChanged}
        >
          <SummaryCard
            title={t("sectionUnverified")}
            subtitle={t("unverifiedFooter")}
            count={filteredCommunity.length}
            symbol="person.2.fill"
            tint="systemOrange"
          />
          <Text font="title3" fontWeight="bold">
            {t("sectionUnverified")}
          </Text>
          <CatalogControls catalog={catalog} count={filteredCommunity.length} />
          {!filteredCommunity.length ? <Text foregroundStyle="secondaryLabel">{t("noResults")}</Text> : null}
          <ScriptRows entries={filteredCommunity} order={catalog.options.order} lang={props.lang}
            onOpen={entry => openEntry(entry, 2)} />
        </Page>
      </Tab>
      <Tab title="" systemImage="magnifyingglass" value={3} role="search">
        <SearchPage
          title={t("title")}
          selectedEntry={detailTab === 3 ? props.selectedEntry : null}
          detailPath={searchDetailPath}
          lang={props.lang}
          onCloseDetail={closeDetail}
          onDismiss={props.onDismiss}
          busy={props.busy}
          error={props.error}
          onRefresh={props.onRefresh}
          onSettingsChanged={props.onSettingsChanged}
          catalog={catalog}
          onOpen={entry => openEntry(entry, 3)}
        />
      </Tab>
      </TabView>
    </ZStack>
  );
}

