import type { Order } from "../catalog";
import { CatalogControls, useCatalog, useRowWindow } from "../CatalogView";
import {
  Button,
  EmptyView,
  LazyVGrid,
  List,
  ProgressView,
  Rectangle,
  Section,
  Text,
  useMemo,
  useObservable,
  ZStack,
} from "scripting";

import { ScriptDetail, SettingsSheet } from "../components";
import {
  type Registry,
  type RegistryEntry,
} from "../registry";
import { t, type Lang } from "../i18n";
import type { AppSettings, LanguagePreference } from "../settings";
import { PAGE_BACKGROUND } from "../theme";
import {
  MacFeaturedScroller,
  MacOverviewCard,
  MacScriptRow,
  MacSummaryCard,
} from "./Cards";
import { useDebouncedQuery } from "../search";

type MacLibraryViewProps = {
  registry: Registry | null;
  lang: Lang;
  query: string;
  onQueryChange: (query: string) => void;
  loading: boolean;
  error: string | null;
  busy: boolean;
  onRefresh: () => Promise<void>;
  onDismiss: () => void;
  onOpen: (entry: RegistryEntry) => void;
  selectedEntry: RegistryEntry | null;
  onCloseDetail: () => void;
  settings: AppSettings;
  showSettings: boolean;
  onSettingsChanged: (value: boolean) => void;
  onLanguageChange: (preference: LanguagePreference) => void;
  showDismissButton?: boolean;
};

type DetailPath = {
  readonly value: boolean;
  setValue: (value: boolean) => void;
};

function MacRows(props: {
  entries: RegistryEntry[];
  order: Order;
  lang: Lang;
  onOpen: (entry: RegistryEntry) => void;
}) {
  const { rows, more } = useRowWindow(props.entries);
  return (
    <LazyVGrid
      columns={[{ size: { type: "adaptive", min: 270 } }]}
      spacing={12}
      padding={{ top: 12 }}
      listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
      listRowSeparator="hidden"
      listRowBackground={<EmptyView />}
    >
      {rows.map(entry => (
        <MacScriptRow key={entry.id || entry.slug} entry={entry} order={props.order}
          lang={props.lang} onOpen={props.onOpen} />
      ))}
      {more ? <Button key={"next-" + rows.length} title={t("showMore")} onAppear={more} action={more} /> : null}
    </LazyVGrid>
  );
}

function MacSectionHeading(props: { title: string; count?: number }) {
  return (
    <Text
      font="title3"
      fontWeight="bold"
      listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
      listRowSeparator="hidden"
      listRowBackground={<EmptyView />}
    >
      {typeof props.count === "number"
        ? props.title + "  ·  " + String(props.count)
        : props.title}
    </Text>
  );
}

function MacPage(props: {
  title: string;
  query: string;
  onQueryChange: (query: string) => void;
  selectedEntry: RegistryEntry | null;
  detailPath: DetailPath;
  lang: Lang;
  onDismiss: () => void;
  onCloseDetail: () => void;
  busy: boolean;
  onRefresh: () => Promise<void>;
  onSettingsChanged: (value: boolean) => void;
  settings: AppSettings;
  showSettings: boolean;
  onLanguageChange: (preference: LanguagePreference) => void;
  showDismissButton: boolean;
  // Scripting JSX permits conditional children in this page body.
  children: any;
}) {
  const searchField = useDebouncedQuery(props.query, props.onQueryChange);
  return (
    <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <Rectangle
        fill={PAGE_BACKGROUND}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        ignoresSafeArea={{ regions: "container", edges: "all" }}
        allowsHitTesting={false}
      />
      <List
        navigationTitle={props.title}
        navigationBarTitleDisplayMode="large"
        listStyle="plain"
        listSectionSpacing={24}
        scrollContentBackground="hidden"
        background={PAGE_BACKGROUND}
        toolbarBackground={{
          style: PAGE_BACKGROUND,
          bars: ["navigationBar"],
        }}
        toolbarBackgroundVisibility={{
          visibility: "visible",
          bars: ["navigationBar"],
        }}
        searchable={{
          value: searchField.value,
          onChanged: searchField.onChanged,
          placement: "toolbar",
          prompt: t("searchPrompt"),
        }}
        toolbar={{
          topBarLeading: props.showDismissButton ? (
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
            props.busy ? (
              <ProgressView key="busy" />
            ) : (
              <Button
                key="refresh"
                title={t("refresh")}
                systemImage="arrow.clockwise"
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
        {props.children}
      </List>
    </ZStack>
  );
}

export function MacLibraryView(props: MacLibraryViewProps) {
  const libraryDetailPath = useObservable<boolean>(false);
  const scripts = useMemo(
    () => props.registry?.scripts || [],
    [props.registry],
  );
  const catalog = useCatalog(scripts, props.query, props.lang);
  const { filteredAll, filteredOfficial, filteredCommunity, officialCount, featured, highlights } = catalog;

  function openEntry(entry: RegistryEntry) {
    catalog.visit(entry);
    props.onOpen(entry);
    libraryDetailPath.setValue(true);
  }

  return (
    <MacPage
      title={t("title")}
      query={props.query}
      onQueryChange={props.onQueryChange}
      selectedEntry={props.selectedEntry}
      detailPath={libraryDetailPath}
      lang={props.lang}
      onDismiss={props.onDismiss}
      onCloseDetail={props.onCloseDetail}
      busy={props.busy}
      onRefresh={props.onRefresh}
      onSettingsChanged={props.onSettingsChanged}
      settings={props.settings}
      showSettings={props.showSettings}
      onLanguageChange={props.onLanguageChange}
      showDismissButton={props.showDismissButton !== false}
    >
      {props.loading ? (
        <Section listRowSeparator="hidden" listRowBackground={<EmptyView />}>
          <ProgressView
            listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
            listRowSeparator="hidden"
            listRowBackground={<EmptyView />}
          />
        </Section>
      ) : null}
      {props.error ? (
        <Section listRowSeparator="hidden" listRowBackground={<EmptyView />}>
          <Text
            foregroundStyle="systemRed"
            listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
            listRowSeparator="hidden"
            listRowBackground={<EmptyView />}
          >
            {t("loadFailedTitle") + " · " + props.error}
          </Text>
        </Section>
      ) : null}

      {props.registry ? (
        <>
          <MacOverviewCard
            total={scripts.length}
            official={officialCount}
            community={scripts.length - officialCount}
          />

          <Section
            header={<MacSectionHeading title={t("featuredSection")} />}
            listRowSeparator="hidden"
            listRowBackground={<EmptyView />}
          >
            <MacFeaturedScroller entries={featured} lang={props.lang} onOpen={openEntry} />
          </Section>

          {!props.query.trim() && !catalog.options.filters.length ? highlights.map(group => group.entries.length ? (
            <Section key={group.title} header={<MacSectionHeading title={t(group.title)} />}
              listRowSeparator="hidden" listRowBackground={<EmptyView />}>
              <MacRows entries={group.entries} order={group.order} lang={props.lang} onOpen={openEntry} />
            </Section>
          ) : null) : null}
          <CatalogControls catalog={catalog} count={filteredAll.length} />

          <Section
            header={
              <MacSectionHeading
                title={t("sectionOfficial")}
                count={filteredOfficial.length}
              />
            }
            listRowSeparator="hidden"
            listRowBackground={<EmptyView />}
          >
            <MacSummaryCard
              title={t("sectionOfficial")}
              subtitle={t("officialFooter")}
              count={filteredOfficial.length}
              symbol="checkmark.seal.fill"
              tint="systemBlue"
            />
            {filteredOfficial.length > 0 ? (
              <MacRows entries={filteredOfficial} order={catalog.options.order} lang={props.lang} onOpen={openEntry} />
            ) : (
              <Text
                foregroundStyle="secondaryLabel"
                listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
                listRowSeparator="hidden"
                listRowBackground={<EmptyView />}
              >
                {t("noResults")}
              </Text>
            )}
          </Section>

          <Section
            header={
              <MacSectionHeading
                title={t("sectionUnverified")}
                count={filteredCommunity.length}
              />
            }
            listRowSeparator="hidden"
            listRowBackground={<EmptyView />}
          >
            <MacSummaryCard
              title={t("sectionUnverified")}
              subtitle={t("unverifiedFooter")}
              count={filteredCommunity.length}
              symbol="person.2.fill"
              tint="systemOrange"
            />
            {filteredCommunity.length > 0 ? (
              <MacRows entries={filteredCommunity} order={catalog.options.order} lang={props.lang} onOpen={openEntry} />
            ) : (
              <Text
                foregroundStyle="secondaryLabel"
                listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
                listRowSeparator="hidden"
                listRowBackground={<EmptyView />}
              >
                {t("noResults")}
              </Text>
            )}
          </Section>
        </>
      ) : null}
    </MacPage>
  );
}
