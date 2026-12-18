import {
  Button,
  DragGesture,
  HStack,
  Image,
  LazyVStack,
  Navigation,
  ProgressView,
  Script,
  ScrollView,
  ScrollViewReader,
  Spacer,
  TapGesture,
  Text,
  TextField,
  VStack,
  modifiers,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Color,
  type DynamicShapeStyle,
  type ScrollViewProxy,
} from "scripting"
import { getClass, type NSObject } from "AppKit"
import {
  CATALOG_TTL_MS,
  clearUsage,
  loadCatalog,
  loadPanelPosition,
  loadUsage,
  pendingCatalogRefresh,
  recordUsage,
  refreshCatalog,
  savePanelPosition,
} from "./catalog"
import { filterEntries, recentEntries, type ScriptEntry, type UsageMap } from "./matcher"
import { isLightColor } from "./metadata"
import { t } from "./i18n"

type KeyPressResult = "handled" | "ignored"
type MousePoint = { x: number, y: number }
type WindowFrame = {
  x?: number
  y?: number
  origin?: { x?: number, y?: number }
  width?: number
  height?: number
}

const CARD_RADIUS = 18
const BADGE_SIZE = 32
const BADGE_RADIUS = 10
const RECENT_LIMIT = 3

const CARD_SHAPE = { type: "rect", cornerRadius: CARD_RADIUS } as const
const ROW_SHAPE = { type: "rect", cornerRadius: 10 } as const

const BADGE_PALETTE: Color[] = [
  "#FF9500", "#FF375F", "#AF52DE", "#5856D6",
  "#007AFF", "#32ADE6", "#34C759", "#00A3A3",
]

function adaptive(light: Color, dark: Color): DynamicShapeStyle {
  return { light, dark }
}

const selectedRowBackground = adaptive("rgba(0, 122, 255, 0.16)", "rgba(10, 132, 255, 0.32)")

function badgeColor(name: string): Color {
  let hash = 0
  for (const char of name) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  }
  return BADGE_PALETTE[hash % BADGE_PALETTE.length]
}

function initialOf(title: string): string {
  const trimmed = title.trim()
  if (!trimmed) return "?"
  const first = Array.from(trimmed)[0] ?? "?"
  return first.toUpperCase()
}

function ResultRow(props: { entry: ScriptEntry, selected: boolean, onSelect: () => void }) {
  const title = props.entry.localizedName || props.entry.name
  const subtitle = props.entry.name !== title ? props.entry.name : undefined
  const icon = props.entry.icon
  const badge = props.entry.color
    ? (props.entry.color as unknown as Color)
    : badgeColor(props.entry.name)
  const symbolColor: Color = isLightColor(props.entry.color) ? "rgba(0,0,0,0.78)" : "white"
  return (
    <HStack
      spacing={10}
      padding={{ horizontal: 10, vertical: 7 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      contentShape="rect"
      gesture={TapGesture().onEnded(props.onSelect)}
      background={props.selected ? { style: selectedRowBackground, shape: ROW_SHAPE } : undefined}
      accessibilityElement="combine"
      accessibilityAddTraits={props.selected ? ["isButton", "isSelected"] : "isButton"}
      accessibilityAction={props.onSelect}
    >
      <HStack
        alignment="center"
        spacing={0}
        frame={{ width: BADGE_SIZE, height: BADGE_SIZE }}
        background={{ style: badge, shape: { type: "rect", cornerRadius: BADGE_RADIUS } }}
      >
        {icon ? (
          <Image systemName={icon} font={16} foregroundStyle={symbolColor} />
        ) : (
          <Text font={14} fontWeight="semibold" foregroundStyle={symbolColor}>{initialOf(title)}</Text>
        )}
      </HStack>
      <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text font="body" fontWeight={props.selected ? "semibold" : "regular"} lineLimit={1}>{title}</Text>
        {subtitle ? (
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>{subtitle}</Text>
        ) : null}
      </VStack>
      {props.selected ? <Text font="caption" foregroundStyle="secondaryLabel">↵</Text> : null}
    </HStack>
  )
}

function SearchPanel(props: { initialX: number, initialY: number }) {
  const dismiss = Navigation.useDismiss()
  const initialCache = useMemo(() => loadCatalog(), [])
  const [usage, setUsage] = useState<UsageMap>(() => loadUsage())
  const [entries, setEntries] = useState<ScriptEntry[]>(() => initialCache?.entries ?? [])
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState("")
  const [query, setQuery] = useState("")
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [focusTick, setFocusTick] = useState(0)
  const [dragDenied, setDragDenied] = useState(false)
  const scroll = useRef<ScrollViewProxy>()
  const finished = useRef(false)
  const dragRef = useRef<{
    window: NSObject
    originX: number
    originY: number
    startMouseX: number
    startMouseY: number
    lastX: number
    lastY: number
  } | null>(null)
  const positionRef = useRef({ x: props.initialX, y: props.initialY })

  const trimmedQuery = query.trim()
  const results = useMemo(
    () => trimmedQuery ? filterEntries(entries, query, usage) : [],
    [entries, query, usage],
  )
  const allEntries = useMemo(
    () => trimmedQuery ? [] : filterEntries(entries, "", usage),
    [entries, usage],
  )
  const recent = useMemo(() => recentEntries(entries, usage, RECENT_LIMIT), [entries, usage])
  const recentNames = useMemo(() => new Set(recent.map(entry => entry.name)), [recent])
  const remaining = useMemo(
    () => trimmedQuery ? results : allEntries.filter(entry => !recentNames.has(entry.name)),
    [trimmedQuery, results, allEntries, recentNames],
  )
  const visible = useMemo(
    () => trimmedQuery ? results : [...recent, ...remaining],
    [trimmedQuery, results, recent, remaining],
  )
  const activeIndex = visible.length === 0 ? -1 : Math.max(0, Math.min(selectedIndex, visible.length - 1))
  const active = activeIndex >= 0 ? visible[activeIndex] : undefined

  function reload() {
    setRefreshing(true)
    setLoadError("")
    refreshCatalog().then(next => {
      setEntries(next)
      setRefreshing(false)
    }).catch(error => {
      console.warn("[脚本速搜] 读取脚本列表失败", error)
      setLoadError(error instanceof Error ? error.message : String(error))
      setRefreshing(false)
    })
  }

  useEffect(() => {
    if (!initialCache || Date.now() - initialCache.at > CATALOG_TTL_MS) reload()
  }, [])

  useEffect(() => {
    let alive = true
    Script.requestAccess(["objcRuntime"]).then(granted => {
      if (alive && !granted.includes("objcRuntime")) setDragDenied(true)
    }).catch(error => {
      console.warn("[脚本速搜] 请求 Objective-C 运行时权限失败", error)
      if (alive) setDragDenied(true)
    })
    return () => { alive = false }
  }, [])

  // Start each new result set at its top item.
  useEffect(() => {
    const first = visible[0]
    if (first) scroll.current?.scrollTo(first.name, "top")
  }, [query, entries])

  function search(value: string) {
    setQuery(value)
    setSelectedIndex(0)
  }

  function ensureVisible(index: number) {
    const item = visible[index]
    if (item) scroll.current?.scrollTo(item.name, "center")
  }

  function move(step: number): KeyPressResult {
    if (!visible.length) return "handled"
    const next = Math.max(0, Math.min(visible.length - 1, activeIndex + step))
    if (next !== activeIndex) {
      setSelectedIndex(next)
      ensureVisible(next)
    }
    return "handled"
  }

  function activate(): KeyPressResult {
    if (active) run(active)
    return "handled"
  }

  function run(entry: ScriptEntry) {
    if (finished.current) return
    finished.current = true
    dismiss(entry.name)
  }

  function clearSearch() {
    search("")
    setFocusTick(value => value + 1)
  }

  function clearRecent() {
    clearUsage()
    setUsage({})
    setSelectedIndex(0)
    setFocusTick(value => value + 1)
  }

  function manualRefresh() {
    reload()
    setFocusTick(value => value + 1)
  }

  function currentMouseLocation(): MousePoint | null {
    try {
      const point = getClass("NSEvent").send<MousePoint>("mouseLocation")
      if (typeof point?.x === "number" && typeof point?.y === "number") return point
      return null
    } catch (error) {
      console.warn("[脚本速搜] 无法读取鼠标位置", error)
      setDragDenied(true)
      return null
    }
  }

  function beginDrag(): boolean {
    if (dragRef.current) return true
    try {
      const app = getClass("NSApplication").send<NSObject>("sharedApplication")
      const window = app.send<NSObject | null>("keyWindow")
      if (!window) return false
      const frame = window.send<WindowFrame>("frame")
      const originX = typeof frame?.x === "number" ? frame.x : frame?.origin?.x
      const originY = typeof frame?.y === "number" ? frame.y : frame?.origin?.y
      if (typeof originX !== "number" || typeof originY !== "number"
        || !Number.isFinite(originX) || !Number.isFinite(originY)) return false
      // Use the screen-fixed cursor position instead of the gesture translation:
      // moving the window changes view-local gesture coordinates and causes a
      // feedback loop (visible jitter) if those are used to position the window.
      const mouse = currentMouseLocation()
      if (!mouse) return false
      dragRef.current = {
        window,
        originX,
        originY,
        startMouseX: mouse.x,
        startMouseY: mouse.y,
        lastX: originX,
        lastY: originY,
      }
      return true
    } catch (error) {
      console.warn("[脚本速搜] 无法开始拖动面板", error)
      setDragDenied(true)
      return false
    }
  }

  function dragChanged() {
    if (!beginDrag()) return
    const drag = dragRef.current
    if (!drag) return
    const mouse = currentMouseLocation()
    if (!mouse) return
    const nextX = Math.round(drag.originX + (mouse.x - drag.startMouseX))
    const nextY = Math.round(drag.originY + (mouse.y - drag.startMouseY))
    if (nextX === drag.lastX && nextY === drag.lastY) return
    try {
      drag.window.send("setFrameOrigin:", { x: nextX, y: nextY })
      drag.lastX = nextX
      drag.lastY = nextY
    } catch (error) {
      console.warn("[脚本速搜] 移动面板失败", error)
      dragRef.current = null
      setDragDenied(true)
    }
  }

  function dragEnded() {
    dragChanged()
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    const mouse = currentMouseLocation()
    const dx = mouse ? mouse.x - drag.startMouseX : drag.lastX - drag.originX
    const dyUp = mouse ? mouse.y - drag.startMouseY : drag.lastY - drag.originY
    const next = {
      x: Math.round(positionRef.current.x + dx),
      y: Math.round(positionRef.current.y - dyUp),
    }
    positionRef.current = next
    savePanelPosition(next)
  }

  const keyHandling = modifiers()
    .onKeyPress({ key: "downArrow", action: () => move(1) })
    .onKeyPress({ key: "upArrow", action: () => move(-1) })
    .onKeyPress({ key: "pageDown", action: () => move(8) })
    .onKeyPress({ key: "pageUp", action: () => move(-8) })
    .onKeyPress({ key: "return", action: activate })

  const initialLoading = entries.length === 0 && !loadError && (refreshing || !initialCache)
  const hasVisualMeta = entries.some(entry => entry.icon || entry.color)
  const statusText = trimmedQuery
    ? t("statusFound", { n: results.length })
    : t("statusSearch", { n: entries.length })
  const hints: string[] = []
  if (refreshing && entries.length > 0) hints.push(t("updating"))
  else if (loadError && entries.length > 0) hints.push(t("updateFailedCache"))
  if (entries.length > 0 && !hasVisualMeta && !refreshing) hints.push(t("allowFilesForIcons"))
  if (dragDenied) hints.push(t("allowObjCToDrag"))
  const statusSuffix = hints.length ? ` · ${hints.join(" · ")}` : ""

  return (
      <VStack
        spacing={10}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        padding={24}
        modifiers={keyHandling}
      >
        <HStack
          spacing={8}
          padding={{ horizontal: 14, vertical: 11 }}
          frame={{ maxWidth: "infinity" }}
          glassEffect={{ glass: UIGlass.regular(), shape: CARD_SHAPE }}
          contentShape="rect"
          highPriorityGesture={DragGesture({ minDistance: 4 }).onChanged(dragChanged).onEnded(dragEnded)}
          help={t("dragPanel")}
        >
          <Image systemName="magnifyingglass" foregroundStyle="secondaryLabel" />
          <TextField
            key={`search-${focusTick}`}
            title={t("searchTitle")}
            labelsHidden
            autofocus
            prompt={t("searchPrompt")}
            textFieldStyle="plain"
            font="title3"
            value={query}
            onChanged={search}
            onSubmit={activate}
            autocorrectionDisabled
            textInputAutocapitalization="never"
            frame={{ maxWidth: "infinity" }}
          />
          {query ? (
            <Button
              title=""
              systemImage="xmark.circle.fill"
              buttonStyle="plain"
              foregroundStyle="secondaryLabel"
              accessibilityLabel={t("clearSearch")}
              action={clearSearch}
            />
          ) : null}
        </HStack>

        <VStack
          spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          glassEffect={{ glass: UIGlass.regular(), shape: CARD_SHAPE }}
        >
          {visible.length > 0 ? (
          <ScrollViewReader>{proxy => {
            scroll.current = proxy
            return (
              <ScrollView frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
                <LazyVStack spacing={2} padding={{ horizontal: 8, top: 10, bottom: 4 }}>
                  {!trimmedQuery ? (
                    <>
                      {recent.length > 0 ? (
                        <HStack
                          spacing={6}
                          padding={{ horizontal: 4, vertical: 2 }}
                          frame={{ maxWidth: "infinity", alignment: "leading" }}
                        >
                          <Text font="caption" fontWeight="medium" foregroundStyle="secondaryLabel">
                            {t("recent")}
                          </Text>
                          <Spacer />
                          <Button
                            title={t("clear")}
                            buttonStyle="glass"
                            controlSize="small"
                            action={clearRecent}
                          />
                        </HStack>
                      ) : null}
                      {recent.map((entry, index) => (
                        <ResultRow
                          key={entry.name}
                          entry={entry}
                          selected={index === activeIndex}
                          onSelect={() => run(entry)}
                        />
                      ))}
                      {remaining.length > 0 ? (
                        <Text
                          font="caption"
                          fontWeight="medium"
                          foregroundStyle="secondaryLabel"
                          padding={{ horizontal: 4, top: 6, bottom: 2 }}
                          frame={{ maxWidth: "infinity", alignment: "leading" }}
                        >
                          {t("allScripts")}
                        </Text>
                      ) : null}
                    </>
                  ) : null}
                  {remaining.map((entry, index) => {
                    const rowIndex = trimmedQuery ? index : recent.length + index
                    return (
                      <ResultRow
                        key={entry.name}
                        entry={entry}
                        selected={rowIndex === activeIndex}
                        onSelect={() => run(entry)}
                      />
                    )
                  })}
                </LazyVStack>
              </ScrollView>
            )
          }}</ScrollViewReader>
        ) : (
          <VStack spacing={10} padding={16} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
            {initialLoading ? (
              <>
                <ProgressView />
                <Text font="callout" foregroundStyle="secondaryLabel">{t("loadingList")}</Text>
              </>
            ) : loadError && entries.length === 0 ? (
              <>
                <Image systemName="exclamationmark.triangle" font={22} foregroundStyle="systemOrange" />
                <Text font="callout" foregroundStyle="secondaryLabel" multilineTextAlignment="center" lineLimit={3}>
                  {t("loadFailed")}
                </Text>
                <Button title={t("retry")} action={manualRefresh} />
              </>
            ) : trimmedQuery ? (
              <>
                <Image systemName="magnifyingglass" font={22} foregroundStyle="secondaryLabel" />
                <Text font="callout" foregroundStyle="secondaryLabel">{t("noMatches")}</Text>
                <Text font="caption" foregroundStyle="secondaryLabel">{t("tryAnother")}</Text>
              </>
            ) : (
              <>
                <Image systemName="magnifyingglass" font={22} foregroundStyle="secondaryLabel" />
                <Text font="callout" foregroundStyle="secondaryLabel">{t("searchHint")}</Text>
                <Text font="caption" foregroundStyle="secondaryLabel" multilineTextAlignment="center" lineLimit={2}>
                  {t("installedCount", { n: entries.length })}
                </Text>
              </>
            )}
          </VStack>
        )}

          <HStack spacing={8} padding={{ horizontal: 14, top: 2, bottom: 10 }}>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {statusText}{statusSuffix}
            </Text>
            <Spacer />
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {t("footerKeys")}
            </Text>
            <Button
              buttonStyle="glass"
              controlSize="small"
              help={t("refreshList")}
              accessibilityLabel={t("refreshList")}
              action={manualRefresh}
            >
              <Image systemName="arrow.clockwise" font={12} />
            </Button>
          </HStack>
        </VStack>
      </VStack>
  )
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function main() {
  const available = await Navigation.getPanelAvailableSize()
  const width = Math.max(320, Math.min(560, available.width - 32)) + 48
  const height = Math.max(200, Math.min(464, available.height - 64)) + 48
  const maxX = Math.max(0, available.width - width)
  const maxY = Math.max(0, available.height - height)
  const defaultPosition = {
    x: Math.round(maxX / 2),
    y: Math.round(Math.max(24, Math.min(120, available.height * 0.14))),
  }
  const saved = loadPanelPosition()
  const position = saved
    ? {
        x: Math.min(maxX, Math.max(0, Math.round(saved.x))),
        y: Math.min(maxY, Math.max(0, Math.round(saved.y))),
      }
    : defaultPosition

  let selected: string | undefined
  try {
    selected = await Navigation.presentPanel<string>({
      element: <SearchPanel initialX={position.x} initialY={position.y} />,
      placement: position,
      width,
      height,
      dismissOnClickOutside: true,
    })
  } catch (error) {
    console.error("[脚本速搜] 无法打开搜索面板", error)
    Script.exit()
    return
  }

  if (selected) {
    recordUsage(selected)
    // Let the panel finish closing before the target script starts.
    await delay(50)
    let failure: unknown = null
    const task = Script.run({ name: selected }).then(
      () => {},
      error => { failure = error },
    )
    // Wait for the target to finish (so a one-time script permission prompt can be
    // answered), but do not hold this launcher open for a long-running script.
    await Promise.race([task, delay(30000)])
    if (failure) {
      console.error("[脚本速搜] 运行脚本失败", failure)
      const message = failure instanceof Error ? failure.message : String(failure)
      await Dialog.alert({ title: t("appName"), message: t("runFailed", { name: selected, message }) }).catch(() => {})
    }
  }

  // Let an in-flight Script.list() and metadata refresh finish so it reaches the cache.
  const pending = pendingCatalogRefresh()
  if (pending) await Promise.race([pending.catch(() => []), delay(8000)])
  Script.exit()
}

main().catch(error => {
  console.error("[脚本速搜] 异常退出", error)
  Script.exit()
})
