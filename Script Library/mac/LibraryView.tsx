import { entryKey } from "../catalog";
import { CatalogControls, useCatalog, useRowWindow } from "../CatalogView";
import {
  Button,
  EmptyView,
  GlassEffectContainer,
  LazyVGrid,
  LazyVStack,
  ProgressView,
  Rectangle,
  ScrollView,
  Text,
  useCallback,
  useMemo,
  useObservable,
  useRef,
  type VirtualNode,
  VStack,
  ZStack,
} from "scripting";

import { ScriptDetail, SettingsSheet } from "../components";
import type { Registry, RegistryEntry } from "../registry";
import { t, type Lang } from "../i18n";
import type { AppSettings, LanguagePreference } from "../settings";
import { PAGE_BACKGROUND, supportsLiquidGlass } from "../theme";
import {
  MacFeaturedScroller,
  MacOverviewCard,
  MacScriptRow,
  MacSummaryCard,
} from "./Cards";
import { gridPadding, minColumnWidth, rowSpacing } from "./gridWindow";
import { WindowedGrid, type GridProps } from "./WindowedGrid";
import { useDebouncedQuery } from "../search";

type MacPageProps = {
  lang: Lang;
  loading: boolean;
  busy: boolean;
  onRefresh: () => Promise<void>;
  onDismiss?: () => void;
  selectedEntry: RegistryEntry | null;
  onCloseDetail: () => void;
  settings: AppSettings;
  showSettings: boolean;
  onSettingsChanged: (value: boolean) => void;
  onLanguageChange: (preference: LanguagePreference) => void;
};

type MacLibraryViewProps = MacPageProps & {
  registry: Registry | null;
  error: string | null;
  onOpen: (entry: RegistryEntry) => void;
  homeColumns?: number;
};

type DetailPath = {
  readonly value: boolean;
  setValue: (value: boolean) => void;
};

function MacRows({ homeColumns, ...props }: GridProps & { homeColumns?: number }) {
  if (homeColumns && props.entries.length > 24) {
    return <WindowedGrid columns={homeColumns} {...props} />;
  }
  return <PagedGrid {...props} homeTab={homeColumns != null} />;
}

function PagedGrid(props: GridProps & { homeTab: boolean }) {
  const { entries, order, lang, onOpen, homeTab } = props;
  const { rows, more } = useRowWindow(entries);
  // Pagination appends to the visible prefix. Only create nodes for new entries.
  const cardFor = useMemo(() => {
    const cards = new WeakMap<RegistryEntry, VirtualNode>();
    return (entry: RegistryEntry) => {
      let card = cards.get(entry);
      if (!card) {
        card = <MacScriptRow key={entryKey(entry)} homeTab={homeTab} entry={entry} order={order} lang={lang} onOpen={onOpen} />;
        cards.set(entry, card);
      }
      return card;
    };
  }, [order, lang, onOpen, homeTab]);
  return (
    <LazyVGrid
      columns={[{ size: { type: "adaptive", min: minColumnWidth } }]}
      spacing={rowSpacing}
    >
      {rows.map(cardFor)}
      {more ? <Button key={"next-" + rows.length} title={t("showMore")} onAppear={more} action={more} /> : null}
    </LazyVGrid>
  );
}

function MacSectionHeading(props: { title: string; count?: number }) {
  return (
    <Text font="title3" fontWeight="bold" padding={{ top: 12 }}>
      {typeof props.count === "number"
        ? props.title + "  ·  " + String(props.count)
        : props.title}
    </Text>
  );
}

function MacPage(props: MacPageProps & {
  searchField: Observable<string>;
  detailPath: DetailPath;
  children: (VirtualNode | null)[];
}) {
  const content = (
    <ScrollView>
      <LazyVStack alignment="leading" spacing={12} padding={gridPadding}>
        {props.children}
      </LazyVStack>
    </ScrollView>
  );
  return (
    <ZStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      navigationTitle={t("title")}
      navigationBarTitleDisplayMode="large"
      toolbarBackground={{
        style: PAGE_BACKGROUND,
        bars: ["navigationBar"],
      }}
      toolbarBackgroundVisibility={{
        visibility: "visible",
        bars: ["navigationBar"],
      }}
      searchable={{
        value: props.searchField,
        placement: "toolbar",
        prompt: t("searchPrompt"),
      }}
      toolbar={{
        topBarLeading: props.onDismiss ? (
          <Button
            title={t("close")}
            systemImage="xmark"
            action={props.onDismiss}
          />
        ) : undefined,
        topBarTrailing: [
          <Button
            key="settings"
            title={t("settingsTitle")}
            systemImage="gearshape"
            action={() => props.onSettingsChanged(true)}
          />,
          props.busy && !props.loading ? (
            <ProgressView
              key="busy"
              progressViewStyle="circular"
              controlSize="small"
              accessibilityLabel={t("loading")}
            />
          ) : (
            <Button
              key="refresh"
              title={t("refresh")}
              systemImage="arrow.clockwise"
              disabled={props.busy}
              action={() => {
                void props.onRefresh();
              }}
            />
          ),
        ],
      }}
      sheet={[
        {
          isPresented: props.showSettings,
          onChanged: props.onSettingsChanged,
          content: (
            <SettingsSheet
              settings={props.settings}
              onLanguageChange={props.onLanguageChange}
              onClose={() => props.onSettingsChanged(false)}
            />
          ),
        },
        {
          isPresented: props.detailPath.value,
          onChanged: (value: boolean) => {
            props.detailPath.setValue(value);
            if (!value) props.onCloseDetail();
          },
          content: props.selectedEntry ? (
            <ScriptDetail
              entry={props.selectedEntry}
              lang={props.lang}
              onClose={() => {
                props.detailPath.setValue(false);
                props.onCloseDetail();
              }}
            />
          ) : (
            <EmptyView />
          ),
        },
      ]}
    >
      <Rectangle
        fill={PAGE_BACKGROUND}
        ignoresSafeArea={{ regions: "container", edges: "all" }}
        allowsHitTesting={false}
      />
      {props.loading ? (
        <VStack alignment="center" spacing={10}>
          <ProgressView progressViewStyle="circular" controlSize="regular" />
          <Text font="headline" foregroundStyle="secondaryLabel">{t("loading")}</Text>
        </VStack>
      ) : supportsLiquidGlass ? (
        <GlassEffectContainer spacing={0}>{content}</GlassEffectContainer>
      ) : content}
    </ZStack>
  );
}

export function MacLibraryView(props: MacLibraryViewProps) {
  const libraryDetailPath = useObservable<boolean>(false);
  const scripts = useMemo(
    () => props.registry?.scripts || [],
    [props.registry],
  );
  const { field, query } = useDebouncedQuery();
  const catalog = useCatalog(scripts, props.lang, query);
  const { filteredAll, filteredOfficial, filteredCommunity, officialCount, featured, highlights } = catalog;

  // Keep card handlers stable while recording visits against the latest catalog.
  const visit = useRef(catalog.visit);
  visit.current = catalog.visit;
  const { onOpen } = props;
  const openEntry = useCallback((entry: RegistryEntry) => {
    visit.current(entry);
    onOpen(entry);
    libraryDetailPath.setValue(true);
  }, [onOpen, libraryDetailPath]);
  const gridProps = { homeColumns: props.homeColumns, lang: props.lang, onOpen: openEntry };

  return (
    <MacPage
      searchField={field}
      selectedEntry={props.selectedEntry}
      detailPath={libraryDetailPath}
      lang={props.lang}
      onDismiss={props.onDismiss}
      onCloseDetail={props.onCloseDetail}
      loading={props.loading}
      busy={props.busy}
      onRefresh={props.onRefresh}
      onSettingsChanged={props.onSettingsChanged}
      settings={props.settings}
      showSettings={props.showSettings}
      onLanguageChange={props.onLanguageChange}
    >
      {props.error ? (
        <Text foregroundStyle="systemRed">{t("loadFailedTitle") + " · " + props.error}</Text>
      ) : null}
      {props.registry ? (
        <>
          <MacOverviewCard
            total={scripts.length}
            official={officialCount}
            community={scripts.length - officialCount}
          />

          <MacSectionHeading title={t("featuredSection")} />
          <MacFeaturedScroller entries={featured} lang={props.lang} onOpen={openEntry} />

          {!query && !catalog.options.filters.length ? highlights.map(group => group.entries.length ? (
            <Fragment key={group.title}>
              <MacSectionHeading title={t(group.title)} />
              <MacRows {...gridProps} entries={group.entries} order={group.order} />
            </Fragment>
          ) : null) : null}
          <CatalogControls catalog={catalog} count={filteredAll.length} />

          <MacSectionHeading title={t("sectionOfficial")} count={filteredOfficial.length} />
          <MacSummaryCard
            title={t("sectionOfficial")}
            subtitle={t("officialFooter")}
            count={filteredOfficial.length}
            symbol="checkmark.seal.fill"
            tint="systemBlue"
          />
          {filteredOfficial.length > 0 ? (
            <MacRows {...gridProps} entries={filteredOfficial} order={catalog.options.order} />
          ) : (
            <Text foregroundStyle="secondaryLabel">{t("noResults")}</Text>
          )}

          <MacSectionHeading title={t("sectionUnverified")} count={filteredCommunity.length} />
          <MacSummaryCard
            title={t("sectionUnverified")}
            subtitle={t("unverifiedFooter")}
            count={filteredCommunity.length}
            symbol="person.2.fill"
            tint="systemOrange"
          />
          {filteredCommunity.length > 0 ? (
            <MacRows {...gridProps} entries={filteredCommunity} order={catalog.options.order} />
          ) : (
            <Text foregroundStyle="secondaryLabel">{t("noResults")}</Text>
          )}
        </>
      ) : null}
    </MacPage>
  );
}
