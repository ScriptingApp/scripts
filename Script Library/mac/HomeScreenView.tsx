import {
  NavigationStack,
  useEffect,
  useState,
} from "scripting";

import {
  currentLanguage,
  setLanguagePreference,
  type Lang,
} from "../i18n";
import {
  errorMessage,
  fetchRegistry,
  readCache,
  writeCache,
  type Registry,
  type RegistryCache,
  type RegistryEntry,
} from "../registry";
import {
  loadSettings,
  saveSettings,
  type AppSettings,
  type LanguagePreference,
} from "../settings";
import { MacLibraryView } from "./LibraryView";

export default function MacHomeScreenView() {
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
        onDismiss={() => {}}
        onOpen={setSelectedEntry}
        selectedEntry={selectedEntry}
        onDetailChanged={(presented) => {
          if (!presented) setSelectedEntry(null);
        }}
        settings={settings}
        showSettings={showSettings}
        onSettingsChanged={setShowSettings}
        onLanguageChange={updateLanguage}
        showDismissButton={false}
      />
    </NavigationStack>
  );
}
