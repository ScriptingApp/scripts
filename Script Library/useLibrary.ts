import { useEffect, useState } from "scripting"
import { currentLanguage, setLanguagePreference } from "./i18n"
import { fetchRegistry, type Registry, type RegistryEntry } from "./registry"
import { loadSettings, saveSettings, type LanguagePreference } from "./settings"

// The app and the Mac Home tab use the same upstream index and refresh behavior.
export function useLibrary() {
  const [settings, setSettings] = useState(loadSettings)
  const [showSettings, setShowSettings] = useState(false)
  const [query, setQuery] = useState("")
  const [selectedEntry, setSelectedEntry] = useState<RegistryEntry | null>(null)
  const [registry, setRegistry] = useState<Registry | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)

  function onLanguageChange(language: LanguagePreference) {
    setLanguagePreference(language)
    setSettings({ language })
    saveSettings({ language })
  }

  async function onRefresh() {
    setBusy(true)
    setError(null)
    try {
      const next = await fetchRegistry()
      setRegistry(current => {
        if (current && next.version != null && current.version != null) {
          // The release mirror can lag behind the registry branch.
          if (next.version < current.version) return current
          if (next.version === current.version && next.generatedAt === current.generatedAt) return current
        }
        return next
      })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { void onRefresh() }, [])

  return {
    registry, busy, loading: !registry && busy, error, onRefresh,
    lang: currentLanguage(), settings, showSettings, onSettingsChanged: setShowSettings, onLanguageChange,
    query, onQueryChange: setQuery,
    selectedEntry, onOpen: setSelectedEntry, onCloseDetail: () => setSelectedEntry(null),
  }
}
