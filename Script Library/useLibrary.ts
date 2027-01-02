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

type Detail = {
  entry: RegistryEntry
  tab?: number
  zoom?: ZoomSource
  registry?: Registry
}

function useDetail(latest: Registry | null) {
  const [route, setRoute] = useState<{ target: Detail; presented: boolean } | null>(null)
  const detail = route?.target
  // A refreshed index must not move the zoom target during a gesture.
  const registry = detail?.registry ?? latest
  const lifecycle = useMemo(() => ({ visible: false, closing: false }), [detail])

  // The native pop and disappearance callbacks can arrive in either order.
  // Keep the destination and its source list intact until both have happened.
  function present(presented: boolean) {
    if (!detail) return
    const mounted = lifecycle.visible
    lifecycle.closing = !presented && mounted
    setRoute((current) => {
      if (current?.target !== detail || current.presented === presented) return current
      return presented || mounted ? { target: detail, presented } : null
    })
  }

  function finish() {
    if (!lifecycle.closing) return
    lifecycle.closing = false
    setRoute((current) => (current && current.target === detail && !current.presented ? null : current))
  }

  useEffect(() => {
    if (!route || route.presented) return
    // Bound retention if a host replaces the stack without sending onDisappear.
    const fallback = setTimeout(finish, 1200)
    return () => clearTimeout(fallback)
  }, [route])

  return {
    registry,
    detail,
    detailPresented: !!route?.presented,
    onOpen: (entry: RegistryEntry, zoom?: ZoomSource, tab?: number) => {
      const target = { entry, zoom, tab, registry: zoom && registry ? registry : undefined }
      setRoute({ target, presented: true })
    },
    onDetailChanged: present,
    onCloseDetail: () => present(false),
    detailLifecycle: detail?.zoom
      ? {
          onAppear: () => {
            lifecycle.visible = true
          },
          onDisappear: () => {
            lifecycle.visible = false
            finish()
          },
        }
      : undefined,
  }
}

export function useLibrary() {
  const [settings, setSettings] = useState(loadSettings)
  const [showSettings, setShowSettings] = useState(false)
  const feeds = useRegistries()
  const navigation = useDetail(feeds.registry)
  const repos = useRepositoryBrowser(navigation.registry)

  function onLanguageChange(language: LanguagePreference) {
    setLanguagePreference(language)
    const next = { language }
    setSettings(next)
    saveSettings(next)
  }

  return {
    ...feeds,
    ...navigation,
    repos,
    lang: currentLanguage(),
    settings,
    showSettings,
    onSettingsChanged: (visible: boolean) => {
      if (visible) feeds.sources.sync()
      setShowSettings(visible)
    },
    onLanguageChange,
  }
}

export type LibraryState = ReturnType<typeof useLibrary>
export type Library = LibraryState & { registry: Registry; onDismiss?: () => void }
