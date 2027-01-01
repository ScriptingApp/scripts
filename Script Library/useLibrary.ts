import { useEffect, useMemo, useState } from "scripting"
import { currentLanguage, setLanguagePreference } from "./i18n"
import type { Registry, RegistryEntry } from "./registry"
import { useRegistries } from "./registries"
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

export function useLibrary() {
  const [settings, setSettings] = useState(loadSettings)
  const [showSettings, setShowSettings] = useState(false)
  const [selectedEntry, onOpen] = useState<RegistryEntry | null>(null)
  const feeds = useRegistries()
  const repos = useRepositoryBrowser(feeds.registry)

  function onLanguageChange(language: LanguagePreference) {
    setLanguagePreference(language)
    const next = { language }
    setSettings(next)
    saveSettings(next)
  }

  return {
    ...feeds,
    repos,
    lang: currentLanguage(),
    settings,
    showSettings,
    onSettingsChanged: (visible: boolean) => {
      if (visible) feeds.sources.sync()
      setShowSettings(visible)
    },
    onLanguageChange,
    selectedEntry,
    onOpen,
    onCloseDetail: () => onOpen(null),
  }
}

export type LibraryState = ReturnType<typeof useLibrary>
export type Library = LibraryState & { registry: Registry; onDismiss?: () => void }
