import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  Navigation,
  NavigationStack,
  VStack,
  HStack,
  ZStack,
  Group,
  Image,
  Rectangle,
  Circle,
  RoundedRectangle,
  Divider,
  Text,
  Spacer,
  GeometryReader,
  Button,
  Link,
  Menu,
  Script,
  Toggle,
  Picker,
  ColorPicker,
  List,
  Section,
  ProgressView,
  GlassEffectContainer,
  gradient,
  type ButtonStyle,
  type Color,
  type DynamicShapeStyle,
} from "scripting"

import { prepare, readLines, detectFaceRects, detectBarcodeRects, recognizeRegionText, type PreparedImage } from "./lib/ocr"
import {
  MAIN_APP_PREPARE_LIMITS,
  SHARE_EXT_PREPARE_LIMITS,
  cleanupHandoffFileIfOwned,
  formatHandoffSummary,
  isWithinShareBudget,
  loadPreparedFromPath,
  probeImageFile,
  stageHandoffUrl,
} from "./lib/handoff"
import {
  findingsFromLines,
  findingsFromFaces,
  findingsFromBarcodes,
  findingsFromAi,
  inferIdCardNameSlot,
  findingFromIdNameRoi,
  dedupe,
  enabledCount,
} from "./lib/findings"
import { isAiAvailable, scanWithAi } from "./lib/semantic"
import { renderMasked } from "./lib/render"
import {
  latestScreenshot,
  pickFromLibrary,
  fromClipboard,
  copyToClipboard,
  saveToPhotos,
  shareImage,
} from "./lib/intake"
import {
  loadSettings,
  saveSettings,
  DEFAULT_SETTINGS,
  type AutoLoadMode,
  type ConfigurableCoverKey,
  type LanguagePreference,
  type RedactSettings,
} from "./lib/settings"
import { extractAmbientPalette, DEFAULT_AMBIENT, type AmbientPalette } from "./lib/palette"
import { t, setLanguagePreference } from "./lib/i18n"
import type { Finding, MaskStyle, PixelRect } from "./lib/types"

const LANGUAGES = ["zh-Hans", "zh-Hant", "en-US"]

const SUPPORTS_GLASS: boolean = (() => {
  try {
    const major = Number.parseInt(String(Device.systemVersion ?? ""), 10)
    return major >= 26 && typeof UIGlass !== "undefined"
  } catch {
    return false
  }
})()

const PRIMARY_BTN_STYLE: ButtonStyle = SUPPORTS_GLASS ? "glassProminent" : "borderedProminent"
const SECONDARY_BTN_STYLE: ButtonStyle = SUPPORTS_GLASS ? "glass" : "bordered"

const STYLES: { id: MaskStyle; titleKey: string }[] = [
  { id: "mosaic", titleKey: "style_mosaic" },
  { id: "solid", titleKey: "style_solid" },
  { id: "blur", titleKey: "style_blur" },
  { id: "rainbow", titleKey: "style_rainbow" },
]

const COLORS: { id: string; labelKey: string; fill: Color; rgb: [number, number, number] }[] = [
  { id: "black", labelKey: "color_black", fill: "black", rgb: [0, 0, 0] },
  { id: "white", labelKey: "color_white", fill: "white", rgb: [255, 255, 255] },
  { id: "gray", labelKey: "color_gray", fill: "systemGray", rgb: [72, 72, 74] },
  { id: "indigo", labelKey: "color_indigo", fill: "systemIndigo", rgb: [88, 86, 214] },
]

const KIND_META: Record<string, { labelKey: string; icon: string; tint: Color }> = {
  face: { labelKey: "kind_face", icon: "person.crop.square.fill", tint: "systemPink" },
  barcode: { labelKey: "kind_barcode", icon: "qrcode", tint: "systemGray" },
  phone: { labelKey: "kind_phone", icon: "phone.fill", tint: "systemBlue" },
  idCard: { labelKey: "kind_idCard", icon: "person.text.rectangle.fill", tint: "systemIndigo" },
  bankCard: { labelKey: "kind_bankCard", icon: "creditcard.fill", tint: "systemTeal" },
  email: { labelKey: "kind_email", icon: "envelope.fill", tint: "systemCyan" },
  url: { labelKey: "kind_url", icon: "link", tint: "systemBlue" },
  ip: { labelKey: "kind_ip", icon: "network", tint: "systemMint" },
  code: { labelKey: "kind_code", icon: "number", tint: "systemGray" },
  plate: { labelKey: "kind_plate", icon: "car.fill", tint: "systemGreen" },
  otp: { labelKey: "kind_otp", icon: "lock.fill", tint: "systemOrange" },
  secret: { labelKey: "kind_secret", icon: "key.fill", tint: "systemRed" },
  name: { labelKey: "kind_name", icon: "person.fill", tint: "systemIndigo" },
  birthDate: { labelKey: "kind_birthDate", icon: "calendar", tint: "systemOrange" },
  address: { labelKey: "kind_address", icon: "house.fill", tint: "systemGreen" },
  ai: { labelKey: "kind_ai", icon: "sparkles", tint: "systemPurple" },
  manual: { labelKey: "kind_manual", icon: "plus.viewfinder", tint: "systemTeal" },
}

const LANGUAGE_OPTIONS: { id: LanguagePreference; labelKey: string }[] = [
  { id: "system", labelKey: "lang_system" },
  { id: "zh", labelKey: "lang_zh" },
  { id: "en", labelKey: "lang_en" },
]

const AUTOLOAD_OPTIONS: { id: AutoLoadMode; labelKey: string; icon: string }[] = [
  { id: "none", labelKey: "autoload_none", icon: "hand.raised" },
  { id: "latestScreenshot", labelKey: "autoload_screenshot", icon: "sparkles.rectangle.stack" },
  { id: "clipboard", labelKey: "autoload_clipboard", icon: "doc.on.clipboard" },
]

const MODERATE_COVER_ITEMS: { key: ConfigurableCoverKey; labelKey: string; icon: string; tint: Color }[] = [
  { key: "face", labelKey: "kind_face", icon: "person.crop.square.fill", tint: "systemPink" },
  { key: "name", labelKey: "kind_name", icon: "person.fill", tint: "systemIndigo" },
  { key: "birthDate", labelKey: "kind_birthDate", icon: "calendar", tint: "systemOrange" },
  { key: "address", labelKey: "kind_address", icon: "house.fill", tint: "systemGreen" },
  { key: "email", labelKey: "kind_email", icon: "envelope.fill", tint: "systemCyan" },
  { key: "plate", labelKey: "kind_plate", icon: "car.fill", tint: "systemGreen" },
]

const LOW_COVER_ITEMS: { key: ConfigurableCoverKey; labelKey: string; icon: string; tint: Color }[] = [
  { key: "code", labelKey: "kind_code", icon: "number", tint: "systemGray" },
  { key: "url", labelKey: "kind_url", icon: "link", tint: "systemBlue" },
  { key: "ip", labelKey: "kind_ip", icon: "network", tint: "systemMint" },
  { key: "aiMedium", labelKey: "kind_ai_medium", icon: "sparkles", tint: "systemPurple" },
]

const STAGE_BG: DynamicShapeStyle = {
  light: "secondarySystemGroupedBackground",
  dark: "systemBackground",
}

const MOSAIC_PREVIEW_FILL: DynamicShapeStyle = {
  light: "rgba(92, 94, 108, 0.88)",
  dark: "rgba(68, 70, 84, 0.92)",
}

const RAINBOW_PREVIEW_FILL = gradient("linear", {
  colors: ["#FF3B30", "#FF9500", "#FFCC00", "#34C759", "#0094FF", "#5856D6", "#AF52DE"],
  startPoint: "leading",
  endPoint: "trailing",
})

// 4-mask equal-row Home Screen backdrop styles (Mosaic / Solid / Blur / Rainbow)
const HOME_MOSAIC_LIGHT_PALETTE: [number, number, number][] = [
  [194, 201, 220],
  [218, 224, 238],
  [180, 189, 212],
  [234, 238, 247],
  [206, 213, 230],
]

const HOME_MOSAIC_DARK_PALETTE: [number, number, number][] = [
  [24, 28, 40],
  [42, 47, 66],
  [16, 19, 28],
  [54, 60, 82],
  [32, 36, 52],
]

const HOME_SOLID_BAND: DynamicShapeStyle = {
  light: "rgb(202, 200, 246)",
  dark: "rgb(44, 42, 96)",
}

const HOME_BLUR_BASE: DynamicShapeStyle = {
  light: "rgb(234, 239, 248)",
  dark: "rgb(22, 27, 40)",
}

const HOME_RAINBOW_BAND: DynamicShapeStyle = {
  light: gradient("linear", {
    colors: ["#FF9A94", "#FFC473", "#FFE47A", "#88DFA2", "#80C8FF", "#A5A3F5", "#D4A1F0"],
    startPoint: "leading",
    endPoint: "trailing",
  }),
  dark: gradient("linear", {
    colors: ["#752420", "#754814", "#6B5C14", "#1D5E33", "#154E7D", "#333178", "#592875"],
    startPoint: "leading",
    endPoint: "trailing",
  }),
}

function makeMosaicBandImage(palette: [number, number, number][]): UIImage | null {
  try {
    const cols = 18
    const rows = 8
    const out = new Uint8Array(cols * rows * 4)
    let o = 0
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = (x * 5 + y * 11 + (((x + 2) * (y + 3)) % 7)) % palette.length
        const [r, g, b] = palette[idx]
        out[o++] = r
        out[o++] = g
        out[o++] = b
        out[o++] = 255
      }
    }
    return UIImage.fromRGBA(cols, rows, out)
  } catch {
    return null
  }
}

const RULE_CANDIDATE_FILL: DynamicShapeStyle = {
  light: "rgba(255, 149, 0, 0.10)",
  dark: "rgba(255, 159, 10, 0.16)",
}

const AI_CANDIDATE_FILL: DynamicShapeStyle = {
  light: "rgba(175, 82, 222, 0.10)",
  dark: "rgba(191, 90, 242, 0.16)",
}

const INDIGO_PILL_BG: DynamicShapeStyle = {
  light: "rgba(88, 86, 214, 0.14)",
  dark: "rgba(94, 92, 230, 0.24)",
}

const PURPLE_PILL_BG: DynamicShapeStyle = {
  light: "rgba(175, 82, 222, 0.12)",
  dark: "rgba(191, 90, 242, 0.22)",
}

const WARN_BANNER_BG: DynamicShapeStyle = {
  light: "rgba(255, 149, 0, 0.12)",
  dark: "rgba(255, 159, 10, 0.18)",
}

interface DraftBox {
  x: number
  y: number
  width: number
  height: number
}

const MIN_BOX_SIDE = 8
const MASK_TAP_MARGIN = 10

function isTapMovement({ width, height }: { width: number; height: number }): boolean {
  return Math.max(Math.abs(width), Math.abs(height)) < MIN_BOX_SIDE
}

function hapticLight() {
  try {
    HapticFeedback.lightImpact()
  } catch {}
}

function hapticMedium() {
  try {
    HapticFeedback.mediumImpact()
  } catch {}
}

/** Converts ColorPicker output (hex / rgb()) to [r,g,b]. */
function parseColorToRgb(color: string): [number, number, number] {
  const s = (color ?? "").trim()
  if (s.startsWith("#")) {
    let hex = s.slice(1)
    if (hex.length === 3) hex = hex.split("").map(c => c + c).join("")
    if (hex.length >= 6) {
      const r = parseInt(hex.slice(0, 2), 16)
      const g = parseInt(hex.slice(2, 4), 16)
      const b = parseInt(hex.slice(4, 6), 16)
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b]
    }
  }
  const m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])]
  return [0, 0, 0]
}

function shortText(text: string, limit: number): string {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length > limit ? flat.slice(0, limit) + "…" : flat
}

function maskSnippet(f: Finding): string {
  if (f.kind === "face" || f.kind === "barcode" || f.kind === "manual") return f.text
  const flat = f.text.replace(/\s+/g, " ").trim()
  if (flat.length <= 4) return flat.slice(0, 1) + "••"
  const head = flat.slice(0, Math.min(3, Math.floor(flat.length / 3)))
  const tail = flat.slice(-Math.min(4, Math.floor(flat.length / 3)))
  return `${head} •••• ${tail}`
}

function Screen({
  onClose,
  initialImage,
  initialPrepared,
  initialPath,
  initialHandoffUrl,
  initialHandoffDetail,
  isShareExtension = false,
}: {
  onClose: () => void
  /** Image passed explicitly from Share Sheet / Shortcuts. */
  initialImage?: UIImage | null
  /** Pre-normalized image prepared in Share Extension without holding raw full-res bitmap. */
  initialPrepared?: PreparedImage | null
  /** File path passed from Share Sheet (or Main App handoff). */
  initialPath?: string | null
  /** Deep link URL to resume this image in the Main App when Share Sheet exceeds memory limits. */
  initialHandoffUrl?: string | null
  /** Human-readable pixel/size summary for the staged handoff image. */
  initialHandoffDetail?: string | null
  /** Running in-place inside the iOS Share Extension (`runInApp: false`). */
  isShareExtension?: boolean
}) {
  const [settings, setSettings] = useState<RedactSettings>(() => {
    const loaded = loadSettings()
    setLanguagePreference(loaded.language)
    return loaded
  })
  const settingsRef = useRef<RedactSettings>(settings)
  settingsRef.current = settings

  const [prep, setPrep] = useState<PreparedImage | null>(null)
  const [ambient, setAmbient] = useState<AmbientPalette>(DEFAULT_AMBIENT)
  const [findings, setFindings] = useState<Finding[]>([])
  const [style, setStyle] = useState<MaskStyle>(() => settings.lastStyle)
  const [colorIndex, setColorIndex] = useState<number>(() => settings.lastColorIndex)
  const [customColor, setCustomColor] = useState<Color>(() => settings.lastCustomColor as Color)
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<string>("")
  const [toastShown, setToastShown] = useState(false)
  const [aiNote, setAiNote] = useState("")

  const [showCheck, setShowCheck] = useState(false)
  const [showExport, setShowExport] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [expandedKinds, setExpandedKinds] = useState<Record<string, boolean>>({})
  const [peeking, setPeeking] = useState(false)

  // Manual rectangle drawing state
  const [manualMode, setManualMode] = useState(false)
  const [draftBox, setDraftBox] = useState<DraftBox | null>(null)

  // Cached baked output; invalidated whenever findings, style, or solid color changes.
  const [exportImage, setExportImage] = useState<UIImage | null>(null)
  const [handoffUrl, setHandoffUrl] = useState<string | null>(initialHandoffUrl ?? null)
  const [handoffDetail, setHandoffDetail] = useState<string>(initialHandoffDetail ?? "")
  const sourcePathRef = useRef<string | null>(null)
  const detectionRef = useRef(0)

  const notify = useCallback((message: string) => {
    setToast(message)
    setToastShown(true)
    setTimeout(() => setToastShown(false), 2200)
  }, [])

  const triggerExtensionHandoff = useCallback(async (): Promise<boolean> => {
    const src = sourcePathRef.current
    if (!isShareExtension || src == null) return false
    const meta = await probeImageFile(src)
    const url = await stageHandoffUrl(src)
    if (url == null) return false
    try {
      if (await Safari.openURL(url)) {
        onClose()
        return true
      }
    } catch (e) {
      console.warn("Safari.openURL fallback failed", e)
    }
    setPrep(null)
    setExportImage(null)
    setBusy(null)
    setAiNote("")
    setHandoffDetail(formatHandoffSummary(meta))
    setHandoffUrl(url)
    return true
  }, [isShareExtension, onClose])

  const currentSolidRgb = useCallback((): [number, number, number] => {
    return colorIndex < 0 ? parseColorToRgb(String(customColor)) : COLORS[colorIndex].rgb
  }, [colorIndex, customColor])

  const bakeNow = useCallback((): UIImage | null => {
    if (prep == null) return null
    if (exportImage != null) return exportImage
    try {
      const baked = renderMasked(prep, findings, style, currentSolidRgb())
      setExportImage(baked)
      return baked
    } catch (e) {
      if (isShareExtension && sourcePathRef.current != null) {
        void triggerExtensionHandoff()
        return null
      }
      notify(t("generate_failed", { msg: String(e) }))
      return null
    }
  }, [prep, findings, style, currentSolidRgb, exportImage, isShareExtension, triggerExtensionHandoff, notify])

  const runDetection = useCallback(
    async (prepared: PreparedImage) => {
      const detection = ++detectionRef.current
      setShowCheck(false)
      setShowExport(false)
      setManualMode(false)
      setDraftBox(null)
      setFindings([])
      setExpandedKinds({})
      setAiNote("")
      setExportImage(null)
      setHandoffUrl(null)
      setBusy(t("status_recognizing"))
      try {
        setPrep(prepared)
        setAmbient(extractAmbientPalette(prepared.image))

        // In Share Extensions (~120 MB Jetsam cap), run Vision text OCR and face detection sequentially
        // so cold-start ML model & pixel buffers don't peak concurrently on first run.
        const lines = isShareExtension
          ? await readLines(prepared, LANGUAGES)
          : undefined
        const [finalLines, faceRects, barcodeRects] = isShareExtension
          ? [lines!, await detectFaceRects(prepared), await detectBarcodeRects(prepared)]
          : await Promise.all([readLines(prepared, LANGUAGES), detectFaceRects(prepared), detectBarcodeRects(prepared)])
        const curSettings = settingsRef.current
        const faceHits = findingsFromFaces(faceRects, curSettings, t("kind_face"))
        const barcodeHits = findingsFromBarcodes(barcodeRects, curSettings, t("kind_barcode"))
        const ruleHits = findingsFromLines(finalLines, curSettings)
        let merged = dedupe(faceHits.concat(barcodeHits).concat(ruleHits))

        // If a physical ID card was detected but full-image OCR missed the name (e.g. wavy guilloche or vertical framing),
        // re-OCR the cropped/upscaled ID Name slot and fall back to the standard GB Name-slot region if unreadable.
        if (!merged.some(f => f.kind === "name")) {
          const idNameSlot = inferIdCardNameSlot(finalLines, faceRects, {
            width: prepared.width,
            height: prepared.height,
          })
          if (idNameSlot != null) {
            const roiLines = await recognizeRegionText(prepared, idNameSlot.cropRoi, LANGUAGES)
            merged = dedupe(merged.concat(findingFromIdNameRoi(roiLines, idNameSlot, curSettings)))
          }
        }

        if (detection !== detectionRef.current) return
        setFindings(merged)
        setBusy(null)

        const skipAiForMemory = isShareExtension && prepared.width * prepared.height > 4_800_000
        if (isAiAvailable() && !skipAiForMemory && finalLines.length > 0) {
          setAiNote(t("status_ai_scanning"))
          const hits = await scanWithAi(finalLines)
          if (detection !== detectionRef.current) return
          const additions = findingsFromAi(finalLines, hits, settingsRef.current)
          if (additions.length > 0) {
            setFindings(prev => dedupe(prev.concat(additions)))
            setAiNote(t("status_ai_added", { n: additions.length }))
            setTimeout(() => {
              if (detection === detectionRef.current) setAiNote("")
            }, 1800)
          } else {
            setAiNote("")
          }
        }
      } catch (e) {
        if (detection !== detectionRef.current) return
        setBusy(null)
        setAiNote("")
        if (isShareExtension && sourcePathRef.current != null) {
          if (await triggerExtensionHandoff()) return
        }
        notify(t("recognize_failed", { msg: String(e) }))
      }
    },
    [isShareExtension, triggerExtensionHandoff, notify],
  )

  const load = useCallback(
    async (raw: UIImage) => {
      try {
        const prepared = prepare(
          raw,
          isShareExtension ? SHARE_EXT_PREPARE_LIMITS : MAIN_APP_PREPARE_LIMITS,
        )
        await runDetection(prepared)
      } catch (e) {
        setBusy(null)
        setAiNote("")
        if (isShareExtension && sourcePathRef.current != null) {
          if (await triggerExtensionHandoff()) return
        }
        notify(t("recognize_failed", { msg: String(e) }))
      }
    },
    [isShareExtension, runDetection, triggerExtensionHandoff, notify],
  )

  const loadFromPath = useCallback(
    async (path: string) => {
      if (isShareExtension) sourcePathRef.current = path
      setBusy(t("status_loading"))
      try {
        const constraints = isShareExtension ? SHARE_EXT_PREPARE_LIMITS : MAIN_APP_PREPARE_LIMITS
        const prepared = await loadPreparedFromPath(path, constraints)
        if (!isShareExtension) cleanupHandoffFileIfOwned(path)
        if (prepared != null && (!isShareExtension || isWithinShareBudget(prepared))) {
          await runDetection(prepared)
          return
        }
        if (isShareExtension && (await triggerExtensionHandoff())) return
        setBusy(null)
        notify(t("recognize_failed", { msg: "unreadable image" }))
      } catch (e) {
        if (!isShareExtension) cleanupHandoffFileIfOwned(path)
        setBusy(null)
        if (isShareExtension && (await triggerExtensionHandoff())) return
        notify(t("recognize_failed", { msg: String(e) }))
      }
    },
    [isShareExtension, runDetection, triggerExtensionHandoff, notify],
  )

  const bootedRef = useRef(false)
  useEffect(() => {
    if (bootedRef.current) return
    bootedRef.current = true
    let cancelled = false

    async function boot() {
      if (initialHandoffUrl != null) return
      if (initialPrepared != null) {
        await runDetection(initialPrepared)
        return
      }
      if (initialPath != null && initialPath.length > 0) {
        await loadFromPath(initialPath)
        return
      }
      if (initialImage != null) {
        await load(initialImage)
        return
      }
      if (isShareExtension) return

      const mode = settingsRef.current.autoLoad
      if (mode === "latestScreenshot") {
        setBusy(t("status_loading"))
        const recent = await latestScreenshot()
        if (cancelled) return
        if (recent != null) await load(recent)
        else setBusy(null)
      } else if (mode === "clipboard") {
        const pasted = await fromClipboard()
        if (cancelled) return
        if (pasted != null) await load(pasted)
      }
    }

    void boot()
    return () => {
      cancelled = true
    }
  }, [initialHandoffUrl, initialPrepared, initialPath, initialImage, isShareExtension, load, loadFromPath, runDetection])

  useEffect(() => {
    if (isShareExtension || typeof Script?.onResume !== "function") return
    return Script.onResume(event => {
      const next = event?.queryParameters?.handoffPath
      if (typeof next === "string" && next.length > 0) {
        void loadFromPath(next)
      }
    })
  }, [isShareExtension, loadFromPath])

  const updateLanguage = useCallback((lang: LanguagePreference) => {
    hapticLight()
    setLanguagePreference(lang)
    setSettings(prev => {
      const next: RedactSettings = { ...prev, language: lang }
      saveSettings(next)
      return next
    })
  }, [])

  const updateAutoLoad = useCallback((mode: AutoLoadMode) => {
    hapticLight()
    setSettings(prev => {
      const next: RedactSettings = { ...prev, autoLoad: mode }
      saveSettings(next)
      return next
    })
  }, [])

  const updateAutoCover = useCallback((key: ConfigurableCoverKey, on: boolean) => {
    hapticLight()
    setSettings(prev => {
      const next: RedactSettings = {
        ...prev,
        autoCover: { ...prev.autoCover, [key]: on },
      }
      saveSettings(next)
      return next
    })
    setExportImage(null)
    setFindings(prev =>
      prev.map(f => {
        if (key === "aiMedium") {
          return f.kind === "ai" && f.label.endsWith("?") ? { ...f, enabled: on, userEdited: true } : f
        }
        return f.kind === key ? { ...f, enabled: on, userEdited: true } : f
      }),
    )
  }, [])

  const selectStyle = useCallback((nextStyle: MaskStyle) => {
    hapticLight()
    setExportImage(null)
    setStyle(nextStyle)
    setSettings(prev => {
      const next: RedactSettings = { ...prev, lastStyle: nextStyle }
      saveSettings(next)
      return next
    })
  }, [])

  const selectPresetColor = useCallback((index: number) => {
    hapticLight()
    setExportImage(null)
    setColorIndex(index)
    setSettings(prev => {
      const next: RedactSettings = { ...prev, lastColorIndex: index }
      saveSettings(next)
      return next
    })
  }, [])

  const selectCustomColor = useCallback((color: Color) => {
    setExportImage(null)
    setCustomColor(color)
    setColorIndex(-1)
    setSettings(prev => {
      const next: RedactSettings = {
        ...prev,
        lastColorIndex: -1,
        lastCustomColor: String(color),
      }
      saveSettings(next)
      return next
    })
  }, [])

  const resetSettings = useCallback(() => {
    hapticMedium()
    setLanguagePreference(DEFAULT_SETTINGS.language)
    const fresh: RedactSettings = {
      ...DEFAULT_SETTINGS,
      autoCover: { ...DEFAULT_SETTINGS.autoCover },
    }
    setSettings(fresh)
    setStyle(fresh.lastStyle)
    setColorIndex(fresh.lastColorIndex)
    setCustomColor(fresh.lastCustomColor as Color)
    setExportImage(null)
    saveSettings(fresh)
    notify(t("settings_reset_done"))
  }, [notify])

  const toggleOne = useCallback((id: string) => {
    hapticLight()
    setExportImage(null)
    setFindings(prev => prev.map(f => (f.id === id ? { ...f, enabled: !f.enabled, userEdited: true } : f)))
  }, [])

  const removeOne = useCallback((id: string) => {
    hapticLight()
    setExportImage(null)
    setFindings(prev => prev.filter(f => f.id !== id))
  }, [])

  const undoLastManual = useCallback(() => {
    hapticLight()
    setExportImage(null)
    setFindings(prev => {
      for (let i = prev.length - 1; i >= 0; i--) {
        if (prev[i].kind === "manual") {
          return prev.slice(0, i).concat(prev.slice(i + 1))
        }
      }
      return prev
    })
  }, [])

  const setOne = useCallback((id: string, on: boolean) => {
    hapticLight()
    setExportImage(null)
    setFindings(prev => prev.map(f => (f.id === id ? { ...f, enabled: on, userEdited: true } : f)))
  }, [])

  const setKind = useCallback((kind: string, on: boolean) => {
    hapticLight()
    setExportImage(null)
    setFindings(prev => prev.map(f => (f.kind === kind ? { ...f, enabled: on, userEdited: true } : f)))
  }, [])

  const setAll = useCallback((on: boolean) => {
    hapticMedium()
    setExportImage(null)
    setFindings(prev => prev.map(f => ({ ...f, enabled: on, userEdited: true })))
  }, [])

  const toggleExpandKind = useCallback((kind: string) => {
    hapticLight()
    setExpandedKinds(prev => ({ ...prev, [kind]: !prev[kind] }))
  }, [])

  const loadLatest = useCallback(async () => {
    setBusy(t("status_loading"))
    const recent = await latestScreenshot()
    if (recent != null) await load(recent)
    else {
      setBusy(null)
      notify(t("no_screenshot"))
    }
  }, [load, notify])

  const chooseImage = useCallback(async () => {
    const picked = await pickFromLibrary()
    if (picked != null) await load(picked)
  }, [load])

  const pasteImage = useCallback(async () => {
    const pasted = await fromClipboard()
    if (pasted != null) await load(pasted)
    else notify(t("clipboard_empty"))
  }, [load, notify])

  const flashPeek = useCallback(() => {
    hapticLight()
    setPeeking(true)
    setTimeout(() => setPeeking(false), 950)
  }, [])

  const doQuickCopy = useCallback(async () => {
    if (prep == null || enabledCount(findings) === 0) {
      notify(t("nothing_selected"))
      return
    }
    const baked = bakeNow()
    if (baked == null) return
    const ok = await copyToClipboard(baked)
    if (ok) {
      hapticMedium()
      notify(t("copied"))
      if (isShareExtension) {
        setTimeout(() => onClose(), 420)
      }
    } else {
      notify(t("copy_failed"))
    }
  }, [prep, findings, bakeNow, isShareExtension, notify, onClose])

  const doExportCopy = useCallback(async () => {
    if (exportImage == null) return
    const ok = await copyToClipboard(exportImage)
    if (ok) {
      hapticMedium()
      notify(t("copied"))
    } else {
      notify(t("copy_failed"))
    }
  }, [exportImage, notify])

  const doQuickSaveInExt = useCallback(async () => {
    if (prep == null || enabledCount(findings) === 0) {
      notify(t("nothing_selected"))
      return
    }
    const baked = bakeNow()
    if (baked == null) return
    const ok = await saveToPhotos(baked)
    if (ok) {
      hapticMedium()
      notify(t("saved"))
      setTimeout(() => onClose(), 480)
    } else {
      notify(t("save_failed_ext"))
    }
  }, [prep, findings, bakeNow, notify, onClose])

  const openExport = useCallback(() => {
    if (prep == null || enabledCount(findings) === 0) {
      notify(t("nothing_selected"))
      return
    }
    hapticLight()
    setShowExport(true)
    if (exportImage == null) {
      setTimeout(() => {
        try {
          setExportImage(renderMasked(prep, findings, style, currentSolidRgb()))
        } catch (e) {
          notify(t("generate_failed", { msg: String(e) }))
          setShowExport(false)
        }
      }, 70)
    }
  }, [prep, findings, style, currentSolidRgb, exportImage, notify])

  const doSave = useCallback(async () => {
    if (exportImage == null) return
    const ok = await saveToPhotos(exportImage)
    if (ok) {
      hapticMedium()
      setShowExport(false)
      notify(t("saved"))
    } else {
      notify(isShareExtension ? t("save_failed_ext") : t("save_failed"))
    }
  }, [exportImage, isShareExtension, notify])

  const doShare = useCallback(async () => {
    if (exportImage == null) return
    const ok = await shareImage(exportImage)
    if (!ok) notify(t("share_cancelled"))
  }, [exportImage, notify])

  const groups = useMemo(() => {
    const order: string[] = []
    const map: Record<string, { kind: string; total: number; on: number; items: Finding[] }> = {}
    for (const f of findings) {
      if (map[f.kind] == null) {
        map[f.kind] = { kind: f.kind, total: 0, on: 0, items: [] }
        order.push(f.kind)
      }
      map[f.kind].total++
      if (f.enabled) map[f.kind].on++
      map[f.kind].items.push(f)
    }
    return order.map(kind => map[kind])
  }, [findings])

  const enabled = enabledCount(findings)
  const allOn = findings.length > 0 && enabled === findings.length
  const manualCount = useMemo(() => findings.filter(f => f.kind === "manual").length, [findings])

  const solidFill: Color = colorIndex < 0 ? customColor : COLORS[colorIndex].fill

  function renderMaskOverlay(f: Finding, box: DraftBox) {
    const { width: w, height: h } = box
    const isArea = f.kind === "face" || f.kind === "manual"
    const rx = isArea
      ? Math.min(10, Math.max(4, Math.round(Math.min(w, h) * 0.12)))
      : Math.min(5, Math.max(3, Math.round(h * 0.22)))
    const cx = box.x + w / 2
    const cy = box.y + h / 2
    const handleTap = manualMode ? undefined : () => toggleOne(f.id)

    if (!f.enabled) {
      const isAi = f.source === "ai"
      const strokeTone: Color = isAi ? "systemPurple" : "systemOrange"
      return (
        <RoundedRectangle
          key={f.id}
          cornerRadius={rx}
          style="continuous"
          fill={isAi ? AI_CANDIDATE_FILL : RULE_CANDIDATE_FILL}
          stroke={{ shapeStyle: strokeTone, strokeStyle: { lineWidth: 1.5, dash: [5, 3] } }}
          frame={{ width: w, height: h }}
          position={{ x: cx, y: cy }}
          onTapGesture={handleTap}
        />
      )
    }

    const activeStroke =
      manualMode && f.kind === "manual"
        ? { shapeStyle: "systemTeal" as Color, strokeStyle: { lineWidth: 1.5, dash: [4, 2] } }
        : "separator"

    if (style === "rainbow") {
      return (
        <RoundedRectangle
          key={f.id}
          cornerRadius={rx}
          style="continuous"
          fill={RAINBOW_PREVIEW_FILL}
          stroke={activeStroke}
          frame={{ width: w, height: h }}
          position={{ x: cx, y: cy }}
          onTapGesture={handleTap}
        />
      )
    }

    if (style === "blur") {
      return (
        <RoundedRectangle
          key={f.id}
          cornerRadius={rx}
          style="continuous"
          fill="regularMaterial"
          stroke={activeStroke}
          frame={{ width: w, height: h }}
          position={{ x: cx, y: cy }}
          onTapGesture={handleTap}
        />
      )
    }

    if (style === "solid") {
      return (
        <RoundedRectangle
          key={f.id}
          cornerRadius={rx}
          style="continuous"
          fill={solidFill}
          stroke={activeStroke}
          frame={{ width: w, height: h }}
          position={{ x: cx, y: cy }}
          onTapGesture={handleTap}
        />
      )
    }

    return (
      <RoundedRectangle
        key={f.id}
        cornerRadius={rx}
        style="continuous"
        fill={MOSAIC_PREVIEW_FILL}
        stroke={
          manualMode && f.kind === "manual"
            ? activeStroke
            : { shapeStyle: "rgba(255, 255, 255, 0.28)", strokeStyle: { lineWidth: 0.8, dash: [3, 2] } }
        }
        frame={{ width: w, height: h }}
        position={{ x: cx, y: cy }}
        onTapGesture={handleTap}
      />
    )
  }

  function renderHomeActionButton({
    icon,
    title,
    prominent,
    innerWidth,
    action,
  }: {
    icon: string
    title: string
    prominent: boolean
    innerWidth: number
    action: () => void
  }) {
    const fg: Color = prominent ? "white" : "label"
    const iconFg: Color = prominent ? "white" : "systemIndigo"
    return (
      <Button
        action={() => {
          hapticLight()
          action()
        }}
        buttonStyle={prominent ? PRIMARY_BTN_STYLE : SECONDARY_BTN_STYLE}
        buttonBorderShape="capsule"
        controlSize="large"
        tint={prominent ? "systemIndigo" : undefined}
        background={
          SUPPORTS_GLASS || prominent ? undefined : { style: "regularMaterial", shape: "capsule" }
        }
      >
        <HStack
          alignment="center"
          spacing={8}
          frame={{ width: innerWidth, height: 26, alignment: "center" }}
        >
          <Image
            systemName={icon}
            font="subheadline"
            fontWeight="semibold"
            foregroundStyle={iconFg}
          />

          <Text
            font="body"
            fontWeight="semibold"
            foregroundStyle={fg}
            lineLimit={1}
            minScaleFactor={0.82}
          >
            {title}
          </Text>
        </HStack>
      </Button>
    )
  }

  const homeMosaicPair = useMemo(() => {
    if (prep != null) return null
    const light = makeMosaicBandImage(HOME_MOSAIC_LIGHT_PALETTE)
    const dark = makeMosaicBandImage(HOME_MOSAIC_DARK_PALETTE)
    if (light == null || dark == null) return null
    return { light, dark }
  }, [prep == null])

  function renderEmptyState(size: { width: number; height: number }) {
    const innerBtnWidth = Math.min(232, Math.max(188, Math.floor(size.width - 112)))

    return (
      <VStack
        spacing={16}
        padding={{ horizontal: 20, top: 12, bottom: 12 }}
        frame={{ width: size.width, height: size.height }}
      >
        {/* Top bar on borderless Home Screen: Settings button (+ Close in Share Extension) */}
        <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
          <Button
            action={() => {
              hapticLight()
              setShowSettings(true)
            }}
            buttonStyle={SECONDARY_BTN_STYLE}
            buttonBorderShape="circle"
            accessibilityLabel={t("settings_title")}
            background={SUPPORTS_GLASS ? undefined : { style: "regularMaterial", shape: "circle" }}
          >
            <Image systemName="gearshape" font="subheadline" fontWeight="semibold" foregroundStyle="label" padding={4} />
          </Button>

          <Spacer />

          {isShareExtension ? (
            <Button
              action={onClose}
              buttonStyle={SECONDARY_BTN_STYLE}
              buttonBorderShape="circle"
              accessibilityLabel={t("close")}
              background={SUPPORTS_GLASS ? undefined : { style: "regularMaterial", shape: "circle" }}
            >
              <Image systemName="xmark" font="caption" fontWeight="bold" foregroundStyle="label" padding={5} />
            </Button>
          ) : null}
        </HStack>

        <Spacer />

        {handoffUrl != null ? (
          <>
            <VStack spacing={10}>
              <ZStack
                frame={{ width: 64, height: 64 }}
                background={{
                  style: "systemIndigo",
                  shape: { type: "rect", cornerRadius: 18, style: "continuous" },
                }}
                shadow={{ color: "rgba(88, 86, 214, 0.34)", radius: 14, y: 6 }}
              >
                <Image
                  systemName="arrow.up.forward.app.fill"
                  font="title2"
                  fontWeight="bold"
                  foregroundStyle="white"
                />
              </ZStack>

              <Text font="title3" fontWeight="bold" foregroundStyle="label">
                {t("handoff_title")}
              </Text>

              <Text
                font="subheadline"
                fontWeight="medium"
                foregroundStyle="secondaryLabel"
                multilineTextAlignment="center"
                padding={{ horizontal: 20 }}
              >
                {t("handoff_subtitle")}
              </Text>

              {handoffDetail.length > 0 ? (
                <Text
                  font="caption"
                  fontWeight="semibold"
                  foregroundStyle="secondaryLabel"
                  padding={{ horizontal: 10, vertical: 5 }}
                  background={{
                    style: "regularMaterial",
                    shape: "capsule",
                  }}
                >
                  {handoffDetail}
                </Text>
              ) : null}
            </VStack>

            <VStack spacing={11} padding={{ top: 8 }}>
              <Link url={handoffUrl}>
                <HStack
                  alignment="center"
                  spacing={8}
                  frame={{ width: innerBtnWidth + 24, height: 48, alignment: "center" }}
                  background={{
                    style: "systemIndigo",
                    shape: "capsule",
                  }}
                  shadow={{ color: "rgba(88, 86, 214, 0.30)", radius: 12, y: 4 }}
                >
                  <Image
                    systemName="arrow.up.forward.app.fill"
                    font="subheadline"
                    fontWeight="semibold"
                    foregroundStyle="white"
                  />
                  <Text font="body" fontWeight="semibold" foregroundStyle="white" lineLimit={1}>
                    {t("handoff_open_app")}
                  </Text>
                </HStack>
              </Link>
            </VStack>
          </>
        ) : (
          <>
            <VStack spacing={10}>
              <ZStack
                frame={{ width: 64, height: 64 }}
                background={{
                  style: "systemIndigo",
                  shape: { type: "rect", cornerRadius: 18, style: "continuous" },
                }}
                shadow={{ color: "rgba(88, 86, 214, 0.34)", radius: 14, y: 6 }}
              >
                <Image systemName="eye.slash.fill" font="title2" fontWeight="bold" foregroundStyle="white" />
              </ZStack>

              <Text font="title" fontWeight="bold" foregroundStyle="label">
                {t("app_name")}
              </Text>

              <Text
                font="subheadline"
                fontWeight="medium"
                foregroundStyle="secondaryLabel"
                multilineTextAlignment="center"
                padding={{ horizontal: 16 }}
              >
                {t("empty_subtitle")}
              </Text>
            </VStack>

            <VStack spacing={11} padding={{ top: 6 }}>
              {!isShareExtension
                ? renderHomeActionButton({
                    icon: "photo.badge.plus",
                    title: t("pick_photo"),
                    prominent: true,
                    innerWidth: innerBtnWidth,
                    action: chooseImage,
                  })
                : null}

              {renderHomeActionButton({
                icon: "doc.on.clipboard",
                title: t("paste"),
                prominent: isShareExtension,
                innerWidth: innerBtnWidth,
                action: pasteImage,
              })}

              {!isShareExtension
                ? renderHomeActionButton({
                    icon: "sparkles.rectangle.stack",
                    title: t("source_latest"),
                    prominent: false,
                    innerWidth: innerBtnWidth,
                    action: loadLatest,
                  })
                : null}
            </VStack>
          </>
        )}

        <Spacer />

        {busy != null ? (
          <HStack spacing={6}>
            <ProgressView progressViewStyle="circular" scaleEffect={0.72} />
            <Text font="caption" fontWeight="medium" foregroundStyle="label">{busy}</Text>
          </HStack>
        ) : handoffUrl == null ? (
          <HStack spacing={5}>
            <Image systemName="sparkles" font="caption" foregroundStyle="secondaryLabel" />
            <Text font="caption" fontWeight="medium" foregroundStyle="secondaryLabel">
              {t("empty_share_tip")}
            </Text>
          </HStack>
        ) : null}
      </VStack>
    )
  }

  /** Renders the slim status strip (and solid color swatches when in Solid mode) in the dedicated slot between image and dock. */
  function renderBottomGapStatus() {
    if (peeking) {
      return (
        <HStack
          spacing={6}
          padding={{ horizontal: 12, vertical: 4 }}
          background={{ style: "systemOrange", shape: "capsule" }}
        >
          <Image systemName="eye.fill" font="caption2" fontWeight="semibold" foregroundStyle="black" />
          <Text font="caption" fontWeight="semibold" foregroundStyle="black" lineLimit={1}>
            {t("status_original")}
          </Text>
        </HStack>
      )
    }

    if (manualMode && busy == null) {
      return (
        <HStack spacing={8}>
          <HStack
            spacing={6}
            padding={{ horizontal: 12, vertical: 4 }}
            background={{ style: "systemIndigo", shape: "capsule" }}
          >
            <Image systemName="plus.viewfinder" font="caption2" fontWeight="semibold" foregroundStyle="white" />
            <Text font="caption" fontWeight="semibold" foregroundStyle="white" lineLimit={1}>
              {t("status_manual")}
            </Text>
          </HStack>

          {manualCount > 0 ? (
            <Button action={undoLastManual} buttonStyle="plain">
              <HStack
                spacing={4}
                padding={{ horizontal: 10, vertical: 4 }}
                background={{ style: "tertiarySystemFill", shape: "capsule" }}
              >
                <Image systemName="arrow.uturn.backward" font="caption2" fontWeight="semibold" foregroundStyle="label" />
                <Text font="caption" fontWeight="semibold" foregroundStyle="label" lineLimit={1}>
                  {t("undo_manual_short")}
                </Text>
              </HStack>
            </Button>
          ) : null}
        </HStack>
      )
    }

    if (style === "solid") {
      return (
        <HStack spacing={8} frame={{ maxWidth: "infinity" }} padding={{ horizontal: 4 }}>
          {busy != null ? (
            <HStack spacing={5}>
              <ProgressView progressViewStyle="circular" scaleEffect={0.65} />
              <Text font="caption" fontWeight="medium" foregroundStyle="secondaryLabel" lineLimit={1}>
                {busy}
              </Text>
            </HStack>
          ) : aiNote.length > 0 ? (
            <HStack spacing={4}>
              <Image systemName="sparkles" font="caption2" foregroundStyle="systemPurple" />
              <Text font="caption" fontWeight="medium" foregroundStyle="secondaryLabel" lineLimit={1}>
                {aiNote}
              </Text>
            </HStack>
          ) : (
            <HStack spacing={4}>
              <Image
                systemName="checkmark.shield.fill"
                font="caption2"
                foregroundStyle={isShareExtension ? "systemGreen" : "systemIndigo"}
              />
              <Text font="caption" fontWeight="medium" foregroundStyle="secondaryLabel" lineLimit={1} monospacedDigit={true}>
                {t("status_count_short", { on: enabled })}
              </Text>
            </HStack>
          )}

          <Spacer />

          <HStack spacing={8}>
            {COLORS.map((item, index) => {
              const selected = colorIndex === index
              return (
                <ZStack
                  key={item.id}
                  frame={{ width: 28, height: 28 }}
                  contentShape="rect"
                  accessibilityLabel={t(item.labelKey)}
                  onTapGesture={() => selectPresetColor(index)}
                >
                  <Circle
                    fill="clear"
                    stroke={
                      selected
                        ? { shapeStyle: "systemIndigo", strokeStyle: { lineWidth: 2 } }
                        : "separator"
                    }
                    frame={{ width: 26, height: 26 }}
                  />
                  <Circle
                    fill={item.fill}
                    stroke="separator"
                    frame={{ width: 19, height: 19 }}
                  />
                </ZStack>
              )
            })}

            <ColorPicker
              title=""
              supportsOpacity={false}
              value={customColor}
              onChanged={selectCustomColor}
            />
          </HStack>
        </HStack>
      )
    }

    if (busy != null) {
      return (
        <HStack spacing={6}>
          <ProgressView progressViewStyle="circular" scaleEffect={0.68} />
          <Text font="caption" fontWeight="medium" foregroundStyle="secondaryLabel" lineLimit={1}>
            {busy}
          </Text>
        </HStack>
      )
    }

    if (aiNote.length > 0) {
      return (
        <HStack spacing={5}>
          <Image systemName="sparkles" font="caption2" foregroundStyle="systemPurple" />
          <Text font="caption" fontWeight="medium" foregroundStyle="secondaryLabel" lineLimit={1}>
            {aiNote}
          </Text>
        </HStack>
      )
    }

    if (findings.length > 0) {
      return (
        <HStack spacing={5}>
          <Image
            systemName="checkmark.shield.fill"
            font="caption2"
            foregroundStyle={isShareExtension ? "systemGreen" : "systemIndigo"}
          />
          <Text font="caption" fontWeight="medium" foregroundStyle="secondaryLabel" lineLimit={1} monospacedDigit={true}>
            {isShareExtension
              ? t("status_ext_ready", { on: enabled })
              : t("status_count", { on: enabled })}
          </Text>
        </HStack>
      )
    }

    return (
      <HStack spacing={5}>
        <Image systemName="plus.viewfinder" font="caption2" foregroundStyle="tertiaryLabel" />
        <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
          {t("status_none_found")}
        </Text>
      </HStack>
    )
  }

  function renderCanvas(size: { width: number; height: number }) {
    if (prep == null) {
      return renderEmptyState(size)
    }

    // With no top navigation bar, screenshots use the full upper safe area with balanced proportions
    const insetX = 6
    const topMargin = 10
    const statusZoneH = 34
    const availW = Math.max(40, size.width - insetX * 2)
    const availH = Math.max(40, size.height - topMargin - statusZoneH)
    const k = Math.min(availW / prep.width, availH / prep.height)
    const dispW = prep.width * k
    const dispH = prep.height * k
    const ox = (size.width - dispW) / 2
    const oy = topMargin + (availH - dispH) / 2
    const cy = oy + dispH / 2
    const statusY = size.height - statusZoneH / 2 + 1

    const masks = peeking ? [] : findings.map(f => ({
      finding: f,
      box: {
        x: ox + f.rect.x * k,
        y: oy + f.rect.y * k,
        width: Math.max(6, f.rect.width * k),
        height: Math.max(6, f.rect.height * k),
      },
    }))

    // Use the same point-space boxes as the preview. Direct hits take precedence
    // over nearby small targets; equal distances follow the visual stacking order.
    function tapMask(x: number, y: number) {
      if (x < ox || y < oy || x > ox + dispW || y > oy + dispH) return
      let target: Finding | undefined
      let best = Infinity
      for (let i = masks.length - 1; i >= 0; i--) {
        const { finding, box } = masks[i]
        const dx = Math.max(0, box.x - x, x - box.x - box.width)
        const dy = Math.max(0, box.y - y, y - box.y - box.height)
        const distance = Math.hypot(dx, dy)
        if (distance > MASK_TAP_MARGIN || distance >= best) continue
        target = finding
        best = distance
        if (distance === 0) break
      }
      if (target == null) return
      if (target.kind === "manual") removeOne(target.id)
      else toggleOne(target.id)
    }

    const clampToImageBox = (sx: number, sy: number, ex: number, ey: number): DraftBox => {
      const x0 = Math.max(ox, Math.min(ox + dispW, Math.min(sx, ex)))
      const y0 = Math.max(oy, Math.min(oy + dispH, Math.min(sy, ey)))
      const x1 = Math.max(ox, Math.min(ox + dispW, Math.max(sx, ex)))
      const y1 = Math.max(oy, Math.min(oy + dispH, Math.max(sy, ey)))
      return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
    }

    return (
      <ZStack frame={{ width: size.width, height: size.height }}>
        <Image
          image={prep.image}
          resizable={true}
          frame={{ width: dispW, height: dispH }}
          clipShape={{ type: "rect", cornerRadius: 12, style: "continuous" }}
          overlay={
            <RoundedRectangle
              cornerRadius={12}
              style="continuous"
              fill="clear"
              stroke="separator"
            />
          }
          shadow={{ color: "rgba(0, 0, 0, 0.20)", radius: 14, y: 5 }}
          position={{ x: size.width / 2, y: cy }}
          onLongPressGesture={
            manualMode
              ? undefined
              : {
                  onPressingChanged: (pressed: boolean) => setPeeking(pressed),
                  perform: () => {},
                }
          }
        />

        {masks.map(({ finding, box }) => renderMaskOverlay(finding, box))}

        {draftBox != null && draftBox.width >= 2 && draftBox.height >= 2 ? (
          <RoundedRectangle
            cornerRadius={4}
            style="continuous"
            fill="rgba(88, 86, 214, 0.24)"
            stroke={{ shapeStyle: "systemIndigo", strokeStyle: { lineWidth: 2, dash: [6, 3] } }}
            frame={{ width: draftBox.width, height: draftBox.height }}
            position={{
              x: draftBox.x + draftBox.width / 2,
              y: draftBox.y + draftBox.height / 2,
            }}
          />
        ) : null}

        {/* A single, stable interaction layer above both masks and the draft. */}
        {manualMode ? (
          <Rectangle
            key="manual-input"
            fill="clear"
            frame={{ width: size.width, height: size.height }}
            contentShape="rect"
            onDragGesture={{
              minDistance: 0,
              coordinateSpace: "local",
              onChanged: details => {
                if (isTapMovement(details.translation)) {
                  if (draftBox != null) setDraftBox(null)
                  return
                }
                const box = clampToImageBox(
                  details.startLocation.x,
                  details.startLocation.y,
                  details.location.x,
                  details.location.y,
                )
                setDraftBox(box)
              },
              onEnded: details => {
                setDraftBox(null)
                if (isTapMovement(details.translation)) {
                  tapMask(details.startLocation.x, details.startLocation.y)
                  return
                }
                const box = clampToImageBox(
                  details.startLocation.x,
                  details.startLocation.y,
                  details.location.x,
                  details.location.y,
                )
                if (box.width < MIN_BOX_SIDE || box.height < MIN_BOX_SIDE) return
                const pxRect: PixelRect = {
                  x: Math.max(0, (box.x - ox) / k),
                  y: Math.max(0, (box.y - oy) / k),
                  width: Math.min(prep.width, box.width / k),
                  height: Math.min(prep.height, box.height / k),
                }
                const nextManual: Finding = {
                  id: `m-${Date.now()}-${Math.round(Math.random() * 999)}`,
                  kind: "manual",
                  label: t("kind_manual"),
                  text: `${Math.round(pxRect.width)}×${Math.round(pxRect.height)} px`,
                  rect: pxRect,
                  lineIndex: -1,
                  enabled: true,
                  source: "manual",
                }
                hapticLight()
                setExportImage(null)
                setFindings(prev => prev.concat(nextManual))
              },
            }}
          />
        ) : null}

        <HStack
          frame={{ maxWidth: Math.max(120, size.width - 24) }}
          position={{ x: size.width / 2, y: statusY }}
        >
          {renderBottomGapStatus()}
        </HStack>
      </ZStack>
    )
  }

  function renderDockContent() {
    const hasFindings = findings.length > 0

    return (
      <VStack spacing={10} padding={{ horizontal: 12, vertical: 12 }} frame={{ maxWidth: "infinity" }}>
        {/* Row 1: 4-Style Segmented Picker + Manual Mode + Peek Original (compact original height) */}
        <HStack spacing={7} frame={{ maxWidth: "infinity" }}>
          <Picker
            title={t("style_label")}
            value={style}
            onChanged={(value: string) => selectStyle(value as MaskStyle)}
            pickerStyle="segmented"
          >
            {STYLES.map(item => (
              <Text key={item.id} tag={item.id}>{t(item.titleKey)}</Text>
            ))}
          </Picker>

          <Button
            action={() => {
              hapticLight()
              setPeeking(false)
              setDraftBox(null)
              setManualMode(prev => !prev)
            }}
            buttonStyle="plain"
            accessibilityLabel={t("manual_label")}
          >
            <ZStack
              frame={{ width: 34, height: 32 }}
              background={{
                style: manualMode ? "systemIndigo" : "tertiarySystemFill",
                shape: { type: "rect", cornerRadius: 9, style: "continuous" },
              }}
            >
              <Image
                systemName="plus.viewfinder"
                font="subheadline"
                fontWeight="semibold"
                foregroundStyle={manualMode ? "white" : "label"}
              />
            </ZStack>
          </Button>

          <ZStack
            frame={{ width: 34, height: 32 }}
            contentShape="rect"
            accessibilityLabel={t("peek_label")}
            background={{
              style: peeking ? "systemOrange" : "tertiarySystemFill",
              shape: { type: "rect", cornerRadius: 9, style: "continuous" },
            }}
            onTapGesture={flashPeek}
            onLongPressGesture={{
              onPressingChanged: (pressed: boolean) => setPeeking(pressed),
              perform: () => {},
            }}
          >
            <Image
              systemName={peeking ? "eye.fill" : "eye"}
              font="subheadline"
              fontWeight="medium"
              foregroundStyle={peeking ? "black" : "label"}
            />
          </ZStack>
        </HStack>

        {/* Row 2: 3 Glass Circular Utility Buttons + Copy + Export on the same row */}
        <HStack spacing={7} frame={{ maxWidth: "infinity" }}>
          <Button
            action={() => {
              hapticLight()
              setShowSettings(true)
            }}
            buttonStyle={SECONDARY_BTN_STYLE}
            buttonBorderShape="circle"
            controlSize="regular"
            accessibilityLabel={t("settings_title")}
            background={SUPPORTS_GLASS ? undefined : { style: "regularMaterial", shape: "circle" }}
          >
            <Image
              systemName="gearshape"
              font="subheadline"
              fontWeight="semibold"
              foregroundStyle="label"
              frame={{ width: 22, height: 24 }}
            />
          </Button>

          {!isShareExtension ? (
            <Menu
              accessibilityLabel={t("source_menu")}
              label={
                <ZStack
                  frame={{ width: 38, height: 38 }}
                  glassEffect={SUPPORTS_GLASS ? { glass: UIGlass.regular().interactive(), shape: "circle" } : undefined}
                  background={SUPPORTS_GLASS ? undefined : { style: "regularMaterial", shape: "circle" }}
                  overlay={SUPPORTS_GLASS ? undefined : <Circle fill="clear" stroke="separator" />}
                >
                  <Image
                    systemName="photo.badge.plus"
                    font="subheadline"
                    fontWeight="semibold"
                    foregroundStyle="label"
                  />
                </ZStack>
              }
            >
              <Button title={t("source_library")} systemImage="photo.on.rectangle" action={chooseImage} />
              <Button title={t("source_paste")} systemImage="doc.on.clipboard" action={pasteImage} />
              <Button title={t("source_latest")} systemImage="sparkles.rectangle.stack" action={loadLatest} />
            </Menu>
          ) : (
            <Button
              action={onClose}
              buttonStyle={SECONDARY_BTN_STYLE}
              buttonBorderShape="circle"
              controlSize="regular"
              accessibilityLabel={t("close")}
              background={SUPPORTS_GLASS ? undefined : { style: "regularMaterial", shape: "circle" }}
            >
              <Image
                systemName="xmark"
                font="caption"
                fontWeight="bold"
                foregroundStyle="label"
                frame={{ width: 22, height: 24 }}
              />
            </Button>
          )}

          <Button
            action={() => {
              hapticLight()
              setShowCheck(true)
            }}
            buttonStyle={SECONDARY_BTN_STYLE}
            buttonBorderShape="circle"
            controlSize="regular"
            tint={hasFindings ? "systemIndigo" : undefined}
            accessibilityLabel={t("checklist")}
            background={
              SUPPORTS_GLASS
                ? undefined
                : { style: hasFindings ? INDIGO_PILL_BG : "regularMaterial", shape: "circle" }
            }
          >
            <Image
              systemName="checklist"
              font="subheadline"
              fontWeight="semibold"
              foregroundStyle={hasFindings ? "systemIndigo" : "label"}
              frame={{ width: 22, height: 24 }}
            />
          </Button>

          <Button
            action={doQuickCopy}
            buttonStyle={SECONDARY_BTN_STYLE}
            buttonBorderShape="capsule"
            controlSize="regular"
            frame={{ maxWidth: "infinity" }}
            disabled={prep == null || enabled === 0}
          >
            <HStack spacing={5} frame={{ maxWidth: "infinity", height: 24 }}>
              <Image systemName="doc.on.doc" font="footnote" fontWeight="semibold" foregroundStyle="label" />
              <Text font="subheadline" fontWeight="semibold" foregroundStyle="label" lineLimit={1} minScaleFactor={0.8}>
                {t("copy")}
              </Text>
            </HStack>
          </Button>

          <Button
            action={isShareExtension ? doQuickSaveInExt : openExport}
            buttonStyle={PRIMARY_BTN_STYLE}
            buttonBorderShape="capsule"
            controlSize="regular"
            tint="systemIndigo"
            frame={{ maxWidth: "infinity" }}
            disabled={prep == null || enabled === 0}
          >
            <HStack spacing={5} frame={{ maxWidth: "infinity", height: 24 }}>
              <Image
                systemName={isShareExtension ? "square.and.arrow.down" : "square.and.arrow.up"}
                font="footnote"
                fontWeight="semibold"
                foregroundStyle="white"
              />
              <Text font="subheadline" fontWeight="semibold" foregroundStyle="white" lineLimit={1} minScaleFactor={0.8}>
                {isShareExtension ? t("save_short") : t("export")}
              </Text>
            </HStack>
          </Button>
        </HStack>
      </VStack>
    )
  }

  function renderBottomBar() {
    if (prep == null) return null

    if (SUPPORTS_GLASS) {
      return (
        <VStack padding={{ horizontal: 14, top: 4, bottom: 6 }} frame={{ maxWidth: "infinity" }}>
          <GlassEffectContainer>
            <VStack
              frame={{ maxWidth: "infinity" }}
              background={{
                style: ambient.dockGradient,
                shape: { type: "rect", cornerRadius: 28, style: "continuous" },
              }}
              glassEffect={{
                glass: UIGlass.regular().tint(ambient.glassTint),
                shape: { type: "rect", cornerRadius: 28, style: "continuous" },
              }}
              overlay={
                <RoundedRectangle
                  cornerRadius={28}
                  style="continuous"
                  fill="clear"
                  stroke={ambient.borderTint}
                />
              }
            >
              {renderDockContent()}
            </VStack>
          </GlassEffectContainer>
        </VStack>
      )
    }

    return (
      <VStack padding={{ horizontal: 14, top: 4, bottom: 6 }} frame={{ maxWidth: "infinity" }}>
        <VStack
          frame={{ maxWidth: "infinity" }}
          background={
            <ZStack>
              <RoundedRectangle cornerRadius={28} style="continuous" fill="regularMaterial" />
              <RoundedRectangle cornerRadius={28} style="continuous" fill={ambient.dockGradient} />
            </ZStack>
          }
          overlay={
            <RoundedRectangle
              cornerRadius={28}
              style="continuous"
              fill="clear"
              stroke={ambient.borderTint}
            />
          }
          shadow={{ color: "rgba(0, 0, 0, 0.14)", radius: 14, y: 4 }}
        >
          {renderDockContent()}
        </VStack>
      </VStack>
    )
  }

  function settingsSheet() {
    const activeLangOption =
      LANGUAGE_OPTIONS.find(o => o.id === settings.language) ?? LANGUAGE_OPTIONS[0]

    return (
      <NavigationStack>
        <List
          listStyle="insetGroup"
          navigationTitle={t("settings_title")}
          navigationBarTitleDisplayMode="inline"
          presentationDetents={["medium", "large"] as any}
          presentationDragIndicator="visible"
          toolbar={{
            confirmationAction: (
              <Button title={t("done")} action={() => setShowSettings(false)} fontWeight="semibold" />
            ),
          }}
        >
          <Section header={<Text>{t("settings_general_section")}</Text>}>
            <HStack spacing={12} padding={{ vertical: 2 }}>
              <ZStack frame={{ width: 28, height: 28 }}>
                <RoundedRectangle cornerRadius={7} style="continuous" fill="systemBlue" frame={{ width: 28, height: 28 }} />
                <Image systemName="globe" font="caption" fontWeight="semibold" foregroundStyle="white" />
              </ZStack>
              <Text
                font="body"
                foregroundStyle="label"
                frame={{ maxWidth: "infinity", alignment: "leading" }}
              >
                {t("settings_language")}
              </Text>
              <Menu
                label={
                  <HStack spacing={4}>
                    <Text font="body" foregroundStyle="secondaryLabel">
                      {t(activeLangOption.labelKey)}
                    </Text>
                    <Image systemName="chevron.up.chevron.down" font="caption2" foregroundStyle="tertiaryLabel" />
                  </HStack>
                }
              >
                {LANGUAGE_OPTIONS.map(opt => (
                  <Button
                    key={opt.id}
                    title={t(opt.labelKey)}
                    systemImage={settings.language === opt.id ? "checkmark" : undefined}
                    action={() => updateLanguage(opt.id)}
                  />
                ))}
              </Menu>
            </HStack>
          </Section>

          <Section
            header={<Text>{t("settings_autoload_section")}</Text>}
            footer={<Text>{t("settings_autoload_footer")}</Text>}
          >
            {AUTOLOAD_OPTIONS.map(opt => {
              const active = settings.autoLoad === opt.id
              return (
                <Button
                  key={opt.id}
                  action={() => updateAutoLoad(opt.id)}
                  buttonStyle="plain"
                >
                  <HStack spacing={12} padding={{ vertical: 2 }} frame={{ maxWidth: "infinity" }} contentShape="rect">
                    <Image
                      systemName={opt.icon}
                      font="subheadline"
                      foregroundStyle={active ? "systemIndigo" : "secondaryLabel"}
                      frame={{ width: 24 }}
                    />
                    <Text
                      font="body"
                      foregroundStyle="label"
                      frame={{ maxWidth: "infinity", alignment: "leading" }}
                    >
                      {t(opt.labelKey)}
                    </Text>
                    {active ? (
                      <Image systemName="checkmark" font="subheadline" fontWeight="semibold" foregroundStyle="systemIndigo" />
                    ) : null}
                  </HStack>
                </Button>
              )
            })}
          </Section>

          <Section header={<Text>{t("settings_moderate_section")}</Text>}>
            {MODERATE_COVER_ITEMS.map(item => {
              const title = t(item.labelKey)
              const val = settings.autoCover[item.key]
              return (
                <HStack key={item.key} spacing={12} padding={{ vertical: 2 }}>
                  <ZStack frame={{ width: 28, height: 28 }}>
                    <RoundedRectangle cornerRadius={7} style="continuous" fill={item.tint} frame={{ width: 28, height: 28 }} />
                    <Image systemName={item.icon} font="caption" fontWeight="semibold" foregroundStyle="white" />
                  </ZStack>
                  <Text
                    font="body"
                    foregroundStyle="label"
                    frame={{ maxWidth: "infinity", alignment: "leading" }}
                    contentShape="rect"
                    onTapGesture={() => updateAutoCover(item.key, !val)}
                  >
                    {title}
                  </Text>
                  <Toggle
                    title={title}
                    labelsHidden={true}
                    value={val}
                    onChanged={next => updateAutoCover(item.key, next)}
                    toggleStyle="switch"
                    tint="systemGreen"
                  />
                </HStack>
              )
            })}
          </Section>

          <Section
            header={<Text>{t("settings_low_section")}</Text>}
            footer={<Text>{t("settings_low_footer")}</Text>}
          >
            {LOW_COVER_ITEMS.map(item => {
              const title = t(item.labelKey)
              const val = settings.autoCover[item.key]
              return (
                <HStack key={item.key} spacing={12} padding={{ vertical: 2 }}>
                  <ZStack frame={{ width: 28, height: 28 }}>
                    <RoundedRectangle cornerRadius={7} style="continuous" fill={item.tint} frame={{ width: 28, height: 28 }} />
                    <Image systemName={item.icon} font="caption" fontWeight="semibold" foregroundStyle="white" />
                  </ZStack>
                  <Text
                    font="body"
                    foregroundStyle="label"
                    frame={{ maxWidth: "infinity", alignment: "leading" }}
                    contentShape="rect"
                    onTapGesture={() => updateAutoCover(item.key, !val)}
                  >
                    {title}
                  </Text>
                  <Toggle
                    title={title}
                    labelsHidden={true}
                    value={val}
                    onChanged={next => updateAutoCover(item.key, next)}
                    toggleStyle="switch"
                    tint="systemGreen"
                  />
                </HStack>
              )
            })}
          </Section>

          <Section>
            <Button
              title={t("settings_reset")}
              role="destructive"
              action={resetSettings}
              buttonStyle="borderless"
            />
          </Section>
        </List>
      </NavigationStack>
    )
  }

  function checkSheet() {
    return (
      <NavigationStack>
        <List
          listStyle="insetGroup"
          navigationTitle={t("checklist")}
          navigationBarTitleDisplayMode="inline"
          presentationDetents={["medium", "large"] as any}
          presentationDragIndicator="visible"
          toolbar={{
            confirmationAction: (
              <Button title={t("done")} action={() => setShowCheck(false)} fontWeight="semibold" />
            ),
          }}
        >
          <Section>
            <HStack spacing={12} padding={{ vertical: 4 }}>
              <VStack spacing={3} alignment="leading" frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <HStack spacing={6}>
                  <Image systemName="checkmark.shield.fill" font="subheadline" foregroundStyle="systemIndigo" />
                  <Text font="headline" fontWeight="bold" foregroundStyle="label" monospacedDigit={true}>
                    {t("check_summary", { on: enabled, total: findings.length })}
                  </Text>
                </HStack>
                <Text font="caption" foregroundStyle="secondaryLabel">
                  {isAiAvailable() ? t("check_sub") : t("check_sub_offline")}
                </Text>
              </VStack>

              {findings.length > 0 ? (
                <Button
                  title={allOn ? t("uncover_all") : t("cover_all")}
                  action={() => setAll(!allOn)}
                  buttonStyle={SECONDARY_BTN_STYLE}
                  buttonBorderShape="capsule"
                  controlSize="small"
                  tint="systemIndigo"
                />
              ) : null}
            </HStack>
          </Section>

          {groups.length > 0 ? (
            <Section header={<Text>{t("check_section")}</Text>} footer={<Text>{t("check_hint")}</Text>}>
              {groups.flatMap(group => {
                const meta = KIND_META[group.kind] ?? {
                  labelKey: group.kind,
                  icon: "eye.slash.fill",
                  tint: "systemIndigo" as Color,
                }
                const multi = group.total > 1
                const expanded = multi && Boolean(expandedKinds[group.kind])
                const hasAi = group.items.some(i => i.source === "ai")
                const categoryTitle = t(meta.labelKey)

                const headerRow = (
                  <HStack key={`grp-${group.kind}`} spacing={12} padding={{ vertical: 2 }}>
                    <HStack
                      spacing={12}
                      frame={{ maxWidth: "infinity", alignment: "leading" }}
                      contentShape="rect"
                      onTapGesture={() => {
                        if (multi) toggleExpandKind(group.kind)
                        else setKind(group.kind, !(group.on > 0))
                      }}
                    >
                      <ZStack frame={{ width: 28, height: 28 }}>
                        <RoundedRectangle
                          cornerRadius={7}
                          style="continuous"
                          fill={meta.tint}
                          frame={{ width: 28, height: 28 }}
                        />
                        <Image systemName={meta.icon} font="caption" fontWeight="semibold" foregroundStyle="white" />
                      </ZStack>

                      <VStack spacing={2} alignment="leading" frame={{ maxWidth: "infinity", alignment: "leading" }}>
                        <HStack spacing={6}>
                          <Text font="body" fontWeight="medium" foregroundStyle="label">
                            {categoryTitle}
                          </Text>
                          {hasAi ? (
                            <Text
                              font="caption2"
                              fontWeight="semibold"
                              foregroundStyle="systemPurple"
                              padding={{ horizontal: 5, vertical: 1 }}
                              background={{ style: PURPLE_PILL_BG, shape: "capsule" }}
                            >
                              {t("ai_badge")}
                            </Text>
                          ) : null}
                          {multi ? (
                            <Image
                              systemName={expanded ? "chevron.up" : "chevron.down"}
                              font="caption2"
                              fontWeight="semibold"
                              foregroundStyle="tertiaryLabel"
                            />
                          ) : null}
                        </HStack>

                        <Text font="caption" foregroundStyle="secondaryLabel" monospacedDigit={true}>
                          {multi
                            ? t("group_sub", { on: group.on, total: group.total })
                            : maskSnippet(group.items[0])}
                        </Text>
                      </VStack>
                    </HStack>

                    <Toggle
                      title={categoryTitle}
                      labelsHidden={true}
                      value={group.on > 0}
                      onChanged={value => setKind(group.kind, value)}
                      toggleStyle="switch"
                      tint="systemGreen"
                    />
                  </HStack>
                )

                if (!expanded) return [headerRow]

                const subRows = group.items.map(item => (
                  <HStack
                    key={`sub-${item.id}`}
                    spacing={10}
                    padding={{ leading: 40, vertical: 2 }}
                    frame={{ maxWidth: "infinity" }}
                  >
                    <Text
                      font="footnote"
                      fontDesign="monospaced"
                      foregroundStyle="label"
                      lineLimit={1}
                      frame={{ maxWidth: "infinity", alignment: "leading" }}
                      contentShape="rect"
                      onTapGesture={() => toggleOne(item.id)}
                    >
                      {shortText(item.text, 26)}
                    </Text>

                    <Toggle
                      title={shortText(item.text, 20)}
                      labelsHidden={true}
                      value={item.enabled}
                      onChanged={value => setOne(item.id, value)}
                      toggleStyle="switch"
                      tint="systemGreen"
                    />
                  </HStack>
                ))

                return [headerRow, ...subRows]
              })}
            </Section>
          ) : (
            <Section>
              <Text font="subheadline" foregroundStyle="secondaryLabel">
                {t("check_none")}
              </Text>
            </Section>
          )}
        </List>
      </NavigationStack>
    )
  }

  function exportSheet() {
    const risky = style === "mosaic" || style === "blur"

    return (
      <NavigationStack>
        <VStack
          spacing={14}
          padding={{ horizontal: 20, top: 8, bottom: 14 }}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          background={
            <Rectangle
              fill="systemGroupedBackground"
              ignoresSafeArea={{ regions: "container", edges: "vertical" }}
            />
          }
          navigationTitle={t("export_title")}
          navigationBarTitleDisplayMode="inline"
          presentationDetents={[520, "large"] as any}
          presentationDragIndicator="visible"
          toolbar={{
            confirmationAction: (
              <Button title={t("done")} action={() => setShowExport(false)} fontWeight="semibold" />
            ),
          }}
        >
          <VStack
            spacing={12}
            padding={14}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            background={{
              style: "secondarySystemGroupedBackground",
              shape: { type: "rect", cornerRadius: 20, style: "continuous" },
            }}
          >
            <ZStack
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
              padding={10}
              background={{
                style: STAGE_BG,
                shape: { type: "rect", cornerRadius: 14, style: "continuous" },
              }}
            >
              {exportImage != null ? (
                <Image
                  image={exportImage}
                  resizable={true}
                  scaleToFit={true}
                  clipShape={{ type: "rect", cornerRadius: 8, style: "continuous" }}
                  shadow={{ color: "rgba(0, 0, 0, 0.18)", radius: 10, y: 4 }}
                  contextMenu={{
                    menuItems: (
                      <Group>
                        <Button
                          title={t("save_photos")}
                          systemImage="square.and.arrow.down"
                          action={doSave}
                        />
                        <Button
                          title={t("copy")}
                          systemImage="doc.on.doc"
                          action={doExportCopy}
                        />
                        <Button
                          title={t("share")}
                          systemImage="square.and.arrow.up"
                          action={doShare}
                        />
                      </Group>
                    ),
                    preview: (
                      <Image
                        image={exportImage}
                        resizable={true}
                        scaleToFit={true}
                      />
                    ),
                  }}
                />
              ) : (
                <VStack spacing={10}>
                  <ProgressView progressViewStyle="circular" />
                  <Text font="footnote" foregroundStyle="secondaryLabel">{t("generating")}</Text>
                </VStack>
              )}
            </ZStack>

            <Divider />

            <HStack spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <ZStack frame={{ width: 32, height: 32 }}>
                <RoundedRectangle
                  cornerRadius={8}
                  style="continuous"
                  fill={INDIGO_PILL_BG}
                  frame={{ width: 32, height: 32 }}
                />
                <Image systemName="checkmark.shield.fill" font="subheadline" foregroundStyle="systemIndigo" />
              </ZStack>

              <VStack spacing={2} alignment="leading" frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <Text font="subheadline" fontWeight="semibold" foregroundStyle="label" monospacedDigit={true}>
                  {t("export_summary", { n: enabled })}
                </Text>
                <Text font="caption" foregroundStyle="secondaryLabel">
                  {t("export_exif_clean")}
                </Text>
              </VStack>
            </HStack>

            {risky && exportImage != null ? (
              <HStack
                spacing={8}
                padding={{ horizontal: 12, vertical: 8 }}
                frame={{ maxWidth: "infinity", alignment: "leading" }}
                background={{
                  style: WARN_BANNER_BG,
                  shape: { type: "rect", cornerRadius: 12, style: "continuous" },
                }}
              >
                <Image systemName="exclamationmark.triangle.fill" font="caption" foregroundStyle="systemOrange" />
                <Text font="caption" foregroundStyle="secondaryLabel" frame={{ maxWidth: "infinity", alignment: "leading" }}>
                  {t("risky_hint")}
                </Text>
              </HStack>
            ) : null}
          </VStack>

          <HStack spacing={12} frame={{ maxWidth: "infinity" }}>
            <Button
              action={doShare}
              buttonStyle={SECONDARY_BTN_STYLE}
              buttonBorderShape="capsule"
              controlSize="large"
              frame={{ maxWidth: "infinity" }}
              disabled={exportImage == null}
            >
              <HStack spacing={6} frame={{ maxWidth: "infinity", height: 22 }}>
                <Image systemName="square.and.arrow.up" font="subheadline" fontWeight="semibold" foregroundStyle="label" />
                <Text font="body" fontWeight="semibold" foregroundStyle="label" lineLimit={1} minScaleFactor={0.85}>
                  {t("share")}
                </Text>
              </HStack>
            </Button>

            <Button
              action={doSave}
              buttonStyle={PRIMARY_BTN_STYLE}
              buttonBorderShape="capsule"
              controlSize="large"
              tint="systemIndigo"
              frame={{ maxWidth: "infinity" }}
              disabled={exportImage == null}
            >
              <HStack spacing={6} frame={{ maxWidth: "infinity", height: 22 }}>
                <Image systemName="square.and.arrow.down" font="subheadline" fontWeight="semibold" foregroundStyle="white" />
                <Text font="body" fontWeight="semibold" foregroundStyle="white" lineLimit={1} minScaleFactor={0.85}>
                  {t("save_photos")}
                </Text>
              </HStack>
            </Button>
          </HStack>
        </VStack>
      </NavigationStack>
    )
  }

  function renderBackdrop() {
    if (prep != null) {
      return (
        <Rectangle
          fill={STAGE_BG}
          ignoresSafeArea={{ regions: "container", edges: "vertical" }}
        />
      )
    }

    // Home Screen backdrop split evenly into 4 equal-height rows using the 4 actual mask styles
    return (
      <ZStack ignoresSafeArea={{ regions: "container", edges: "vertical" }}>
        <Rectangle fill={STAGE_BG} />
        <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          {/* Row 1 (25%): Mosaic pixel blocks */}
          <ZStack alignment="bottomLeading" frame={{ maxWidth: "infinity", maxHeight: "infinity" }} clipped={true}>
            {homeMosaicPair != null ? (
              <Image
                image={homeMosaicPair}
                resizable={true}
                interpolation="none"
                frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
              />
            ) : (
              <Rectangle fill={MOSAIC_PREVIEW_FILL} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} />
            )}
            <Text
              font="caption2"
              fontWeight="semibold"
              foregroundStyle="secondaryLabel"
              opacity={0.75}
              padding={{ leading: 12, bottom: 6 }}
            >
              {t("style_mosaic")}
            </Text>
          </ZStack>

          <Divider />

          {/* Row 2 (25%): Solid mask block */}
          <ZStack alignment="bottomLeading" frame={{ maxWidth: "infinity", maxHeight: "infinity" }} clipped={true}>
            <Rectangle fill={HOME_SOLID_BAND} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} />
            <Text
              font="caption2"
              fontWeight="semibold"
              foregroundStyle="secondaryLabel"
              opacity={0.75}
              padding={{ leading: 12, bottom: 6 }}
            >
              {t("style_solid")}
            </Text>
          </ZStack>

          <Divider />

          {/* Row 3 (25%): Frosted Gaussian Blur over simulated private content */}
          <ZStack alignment="bottomLeading" frame={{ maxWidth: "infinity", maxHeight: "infinity" }} clipped={true}>
            <Rectangle fill={HOME_BLUR_BASE} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} />
            <VStack
              spacing={16}
              padding={{ horizontal: 28 }}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
              opacity={0.62}
              blur={{ radius: 13, opaque: false }}
            >
              <HStack spacing={14} frame={{ maxWidth: "infinity" }}>
                <Circle fill="systemPink" frame={{ width: 34, height: 34 }} />
                <VStack spacing={7} alignment="leading">
                  <RoundedRectangle cornerRadius={6} fill="systemIndigo" frame={{ width: 128, height: 13 }} />
                  <RoundedRectangle cornerRadius={5} fill="secondaryLabel" frame={{ width: 196, height: 11 }} />
                </VStack>
                <Spacer />
              </HStack>
              <HStack spacing={12} frame={{ maxWidth: "infinity" }}>
                <Spacer />
                <RoundedRectangle cornerRadius={6} fill="systemTeal" frame={{ width: 148, height: 13 }} />
                <RoundedRectangle cornerRadius={6} fill="systemBlue" frame={{ width: 92, height: 13 }} />
              </HStack>
            </VStack>
            <Rectangle fill="ultraThinMaterial" frame={{ maxWidth: "infinity", maxHeight: "infinity" }} />
            <Text
              font="caption2"
              fontWeight="semibold"
              foregroundStyle="secondaryLabel"
              opacity={0.75}
              padding={{ leading: 12, bottom: 6 }}
            >
              {t("style_blur")}
            </Text>
          </ZStack>

          <Divider />

          {/* Row 4 (25%): Horizontal Rainbow gradient mask */}
          <ZStack alignment="bottomLeading" frame={{ maxWidth: "infinity", maxHeight: "infinity" }} clipped={true}>
            <Rectangle fill={HOME_RAINBOW_BAND} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} />
            <Text
              font="caption2"
              fontWeight="semibold"
              foregroundStyle="secondaryLabel"
              opacity={0.75}
              padding={{ leading: 12, bottom: 22 }}
            >
              {t("style_rainbow")}
            </Text>
          </ZStack>
        </VStack>
      </ZStack>
    )
  }

  const bottomDock = renderBottomBar()

  return (
    <VStack
      spacing={0}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      background={renderBackdrop()}
      interactiveDismissDisabled={manualMode}
      sheet={[
        { isPresented: showSettings, onChanged: setShowSettings, content: settingsSheet() },
        { isPresented: showCheck, onChanged: setShowCheck, content: checkSheet() },
        { isPresented: showExport, onChanged: setShowExport, content: exportSheet() },
      ]}
      toast={{
        message: toast,
        isPresented: toastShown,
        onChanged: (value: boolean) => setToastShown(value),
        duration: 2,
        position: "bottom",
      }}
      safeAreaInset={{
        ...(bottomDock != null ? { bottom: { spacing: 0, content: bottomDock } } : {}),
      }}
    >
      <GeometryReader>{({ size }) => renderCanvas(size)}</GeometryReader>
    </VStack>
  )
}

export default function App({
  initialImage,
  initialPrepared,
  initialPath,
  initialHandoffUrl,
  initialHandoffDetail,
  isShareExtension = false,
}: {
  initialImage?: UIImage | null
  initialPrepared?: PreparedImage | null
  initialPath?: string | null
  initialHandoffUrl?: string | null
  initialHandoffDetail?: string | null
  isShareExtension?: boolean
}) {
  const dismiss = Navigation.useDismiss()
  return (
    <Screen
      onClose={dismiss}
      initialImage={initialImage}
      initialPrepared={initialPrepared}
      initialPath={initialPath}
      initialHandoffUrl={initialHandoffUrl}
      initialHandoffDetail={initialHandoffDetail}
      isShareExtension={isShareExtension}
    />
  )
}
