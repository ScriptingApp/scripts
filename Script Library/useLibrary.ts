import { useEffect, useMemo, useRef, useState } from "scripting"
import { currentLanguage, setLanguagePreference } from "./i18n"
import { fetchRegistry, type Registry, type RegistryEntry } from "./registry"
import { groupRepositories } from "./repositories"
import type { ZoomSource } from "./zoom"
import { loadSettings, saveSettings, type LanguagePreference } from "./settings"

type RepoPath = { zoom?: ZoomSource; selected?: { key: string; zoom?: ZoomSource } }

// Keep the community destination across iPad split-view layout changes.
function useRepositoryBrowser(registry: Registry | null) {
  const directory = useMemo(() => groupRepositories(registry?.scripts ?? []), [registry?.scripts])
  const [path, setPath] = useState<RepoPath | null>(null)
  const selected = path?.selected && directory.byKey.get(path.selected.key)
  useEffect(() => {
    if (path?.selected && !selected) setPath({ zoom: path.zoom })
  }, [path, selected])
  return {
    directory,
    path,
    selected,
    open: (zoom?: ZoomSource) => setPath({ zoom }),
    select: (key: string, zoom?: ZoomSource) => setPath((p) => p && { ...p, selected: { key, zoom } }),
    back: () => setPath((p) => (p?.selected ? { zoom: p.zoom } : null)),
    close: () => setPath(null),
  }
}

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
  const repos = useRepositoryBrowser(registry)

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
    repos,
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
