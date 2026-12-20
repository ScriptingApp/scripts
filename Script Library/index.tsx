import {
  Button,
  EmptyView,
  List,
  Navigation,
  NavigationStack,
  ProgressView,
  Script,
  Text,
  VStack,
  useEffect,
  useState,
} from "scripting";

import { IOSLibraryTabs } from "./ios/LibraryTabs";
import { MacLibraryView } from "./mac/LibraryView";
import {
  errorMessage,
  fetchRegistry,
  readCache,
  writeCache,
  type Registry,
  type RegistryCache,
  type RegistryEntry,
} from "./registry";
import { currentLanguage, setLanguagePreference, t, type Lang } from "./i18n";
import {
  loadSettings,
  saveSettings,
  type AppSettings,
  type LanguagePreference,
} from "./settings";
import { isMac } from "./platform";
import { PAGE_BACKGROUND } from "./theme";

function IOSLoadingView(props: {
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
}) {
  return (
    <NavigationStack>
      <List
        navigationTitle={t("title")}
        navigationBarTitleDisplayMode="inline"
        listStyle="plain"
        scrollContentBackground="hidden"
        background={PAGE_BACKGROUND}
        toolbar={{
          topBarTrailing: props.loading ? (
            <ProgressView />
          ) : (
            <Button
              title=""
              systemImage="arrow.clockwise"
              accessibilityLabel={t("retry")}
              action={() => {
                void props.onRefresh();
              }}
            />
          ),
        }}
      >
        <VStack
          alignment="center"
          spacing={10}
          padding={{ horizontal: 20, vertical: 56 }}
          frame={{ maxWidth: "infinity", alignment: "center" }}
          listRowInsets={{ top: 0, bottom: 0, leading: 0, trailing: 0 }}
          listRowSeparator="hidden"
          listRowBackground={<EmptyView />}
        >
          {props.loading ? <ProgressView /> : null}
          <Text font="headline">
            {props.error ? t("loadFailedTitle") : t("loading")}
          </Text>
          <Text foregroundStyle="secondaryLabel" multilineTextAlignment="center">
            {props.error ||
              (props.loading ? t("loading") : t("loadFailedHint"))}
          </Text>
        </VStack>
      </List>
    </NavigationStack>
  );
}

function App() {
  const dismiss = Navigation.useDismiss();
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [lang, setLang] = useState<Lang>(() => currentLanguage());
  const [showSettings, setShowSettings] = useState(false);
  const [initialCache] = useState<RegistryCache | null>(() => readCache());
  const [registry, setRegistry] = useState<Registry | null>(
    initialCache ? initialCache.registry : null,
  );
  const [loading, setLoading] = useState(initialCache === null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selectedEntry, setSelectedEntry] = useState<RegistryEntry | null>(
    null,
  );

  function updateLanguage(preference: LanguagePreference) {
    setLanguagePreference(preference);
    const nextSettings: AppSettings = { language: preference };
    setSettings(nextSettings);
    saveSettings(nextSettings);
    setLang(currentLanguage());
  }

  async function refresh(): Promise<void> {
    setBusy(true);
    if (registry === null) setLoading(true);
    try {
      const next = await fetchRegistry();
      setRegistry(next);
      setError(null);
      writeCache(next, Date.now());
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
      setBusy(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  if (!isMac) {
    if (!registry) {
      return <IOSLoadingView loading={loading} error={error} onRefresh={refresh} />;
    }
    return (
      <IOSLibraryTabs
        registry={registry}
        lang={lang}
        query={query}
        onQueryChange={setQuery}
        onOpen={setSelectedEntry}
        selectedEntry={selectedEntry}
        onCloseDetail={() => setSelectedEntry(null)}
        onDismiss={dismiss}
        busy={busy}
        onRefresh={refresh}
        settings={settings}
        showSettings={showSettings}
        onSettingsChanged={setShowSettings}
        onLanguageChange={updateLanguage}
      />
    );
  }

  return (
    <NavigationStack>
      <MacLibraryView
        registry={registry}
        lang={lang}
        query={query}
        onQueryChange={setQuery}
        loading={loading}
        error={error}
        busy={busy}
        onRefresh={refresh}
        onDismiss={dismiss}
        onOpen={setSelectedEntry}
        selectedEntry={selectedEntry}
        onDetailChanged={(presented) => {
          if (!presented) setSelectedEntry(null);
        }}
        settings={settings}
        showSettings={showSettings}
        onSettingsChanged={setShowSettings}
        onLanguageChange={updateLanguage}
      />
    </NavigationStack>
  );
}

async function run() {
  await Navigation.present(<App />);
  Script.exit();
}

run().catch(function (error) {
  console.error(error);
  Script.exit();
});
