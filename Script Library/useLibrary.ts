import { useEffect, useRef, useState } from "scripting"
import { currentLanguage, setLanguagePreference } from "./i18n"
import { fetchRegistry, type Registry, type RegistryEntry } from "./registry"
import { loadSettings, saveSettings, type LanguagePreference } from "./settings"

// Standalone and Home both start with the upstream registry. Keep the last successful
// response in this session while refreshing, including when the release mirror lags.
export function useLibrary() {
  const [settings, setSettings] = useState(loadSettings)
  const [showSettings, setShowSettings] = useState(false)
  const [selectedEntry, onOpen] = useState<RegistryEntry | null>(null)
  const [registry, setRegistry] = useState<Registry | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const pending = useRef(false)

  function onLanguageChange(language: LanguagePreference) {
    setLanguagePreference(language)
    const next = { language }
    setSettings(next)
    saveSettings(next)
  }

  async function onRefresh() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError(null)
    try {
      const next = await fetchRegistry()
      setRegistry((current) => {
        if (current?.version != null && next.version != null) {
          if (next.version < current.version) return current
          if (next.version === current.version) {
            if (next.generatedAt === current.generatedAt) return current
            if (
              current.generatedAt &&
              next.generatedAt &&
              Date.parse(next.generatedAt) < Date.parse(current.generatedAt)
            ) {
              return current
            }
          }
        }
        return next
      })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  useEffect(() => {
    void onRefresh()
  }, [])

  return {
    registry,
    busy,
    error,
    onRefresh,
    lang: currentLanguage(),
    settings,
    showSettings,
    onSettingsChanged: setShowSettings,
    onLanguageChange,
    selectedEntry,
    onOpen,
    onCloseDetail: () => onOpen(null),
  }
}

export type Library = ReturnType<typeof useLibrary> & { registry: Registry; onDismiss?: () => void }
