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
  displayName,
  displaySummary,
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

export type MacLibraryViewProps = {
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
  onDetailChanged: (value: boolean) => void;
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

function matchesQuery(entry: RegistryEntry, lang: Lang, needle: string) {
  if (!needle) return true;
  return [
    displayName(entry, lang),
    displaySummary(entry, lang),
    entry.slug,
    entry.repo,
    entry.author?.name,
    entry.author?.github,
    ...(entry.capabilities || []),
    ...(entry.permissions || []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase()
    .includes(needle);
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
  onDetailChanged: (value: boolean) => void;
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
              if (!value) props.onDetailChanged(false);
            },
            content: props.selectedEntry ? (
              <ScriptDetail
                entry={props.selectedEntry}
                lang={props.lang}
                onClose={() => {
                  props.detailPath.setValue(false);
                  props.onDetailChanged(false);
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
  const official = useMemo(
    () => scripts.filter((entry) => entry.trust === "official"),
    [scripts],
  );
  const community = useMemo(
    () => scripts.filter((entry) => entry.trust !== "official"),
    [scripts],
  );
  const normalizedQuery = useMemo(
    () => props.query.trim().toLocaleLowerCase(),
    [props.query],
  );
  const filteredOfficial = useMemo(
    () => official.filter((entry) => matchesQuery(entry, props.lang, normalizedQuery)),
    [official, props.lang, normalizedQuery],
  );
  const filteredCommunity = useMemo(
    () => community.filter((entry) => matchesQuery(entry, props.lang, normalizedQuery)),
    [community, props.lang, normalizedQuery],
  );
  const featuredDay = Math.floor(Date.now() / 86_400_000);
  const featured = useMemo(
    () => dailyFeaturedEntries(scripts, 5),
    [scripts, featuredDay],
  );

  function openEntry(entry: RegistryEntry) {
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
      onDetailChanged={props.onDetailChanged}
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
            {props.error}
          </Text>
        </Section>
      ) : null}

      <MacOverviewCard
        total={scripts.length}
        official={official.length}
        community={community.length}
      />

      <Section
        header={<MacSectionHeading title={t("featuredSection")} />}
        listRowSeparator="hidden"
        listRowBackground={<EmptyView />}
      >
        <MacFeaturedScroller entries={featured} lang={props.lang} onOpen={openEntry} />
      </Section>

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
          count={official.length}
          symbol="checkmark.seal.fill"
          tint="systemBlue"
        />
        {filteredOfficial.length > 0 ? (
          <LazyVGrid
            columns={[{ size: { type: "flexible" } }, { size: { type: "flexible" } }]}
            spacing={12}
            padding={{ top: 12 }}
            listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
            listRowSeparator="hidden"
            listRowBackground={<EmptyView />}
          >
            {filteredOfficial.map((entry) => (
              <MacScriptRow
                key={entry.slug}
                entry={entry}
                lang={props.lang}
                onOpen={openEntry}
              />
            ))}
          </LazyVGrid>
        ) : (
          <Text
            foregroundStyle="secondaryLabel"
            listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
            listRowSeparator="hidden"
            listRowBackground={<EmptyView />}
          >
            {scripts.length > 0 ? t("noResults") : t("loading")}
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
          count={community.length}
          symbol="person.2.fill"
          tint="systemOrange"
        />
        {filteredCommunity.length > 0 ? (
          <LazyVGrid
            columns={[{ size: { type: "flexible" } }, { size: { type: "flexible" } }]}
            spacing={12}
            padding={{ top: 12 }}
            listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
            listRowSeparator="hidden"
            listRowBackground={<EmptyView />}
          >
            {filteredCommunity.map((entry) => (
              <MacScriptRow
                key={entry.slug}
                entry={entry}
                lang={props.lang}
                onOpen={openEntry}
              />
            ))}
          </LazyVGrid>
        ) : (
          <Text
            foregroundStyle="secondaryLabel"
            listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
            listRowSeparator="hidden"
            listRowBackground={<EmptyView />}
          >
            {scripts.length > 0 ? t("noResults") : t("loading")}
          </Text>
        )}
      </Section>
    </MacPage>
  );
}
