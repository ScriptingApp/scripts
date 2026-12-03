import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  Navigation,
  NavigationStack,
  ScrollView,
  VStack,
  HStack,
  ZStack,
  Image,
  Rectangle,
  Circle,
  Capsule,
  RoundedRectangle,
  Divider,
  Text,
  Spacer,
  GeometryReader,
  Button,
  Menu,
  Toggle,
  Picker,
  ColorPicker,
  List,
  Section,
  ProgressView,
  GlassEffectContainer,
  type Color,
  type DynamicShapeStyle,
} from "scripting"

import { prepare, readLines, type PreparedImage } from "./lib/ocr"
import { findingsFromLines, findingsFromAi, dedupe, enabledCount } from "./lib/findings"
import { scanWithAi } from "./lib/semantic"
import { renderMasked } from "./lib/render"
import {
  latestScreenshot,
  pickFromLibrary,
  fromClipboard,
  copyToClipboard,
  saveToPhotos,
  shareImage,
} from "./lib/intake"
import { t } from "./lib/i18n"
import type { Finding, MaskStyle } from "./lib/types"

const LANGUAGES = ["zh-Hans", "zh-Hant", "en-US"]
const SHARE_EXT_MAX_LONG_SIDE = 2880

const SUPPORTS_GLASS: boolean = (() => {
  try {
    const major = Number.parseInt(String(Device.systemVersion ?? ""), 10)
    return major >= 26 && typeof UIGlass !== "undefined"
  } catch {
    return false
  }
})()

const STYLES: { id: MaskStyle; titleKey: string }[] = [
  { id: "mosaic", titleKey: "style_mosaic" },
  { id: "solid", titleKey: "style_solid" },
  { id: "blur", titleKey: "style_blur" },
]

const COLORS: { id: string; labelKey: string; fill: Color; rgb: [number, number, number] }[] = [
  { id: "black", labelKey: "color_black", fill: "black", rgb: [0, 0, 0] },
  { id: "white", labelKey: "color_white", fill: "white", rgb: [255, 255, 255] },
  { id: "gray", labelKey: "color_gray", fill: "systemGray", rgb: [72, 72, 74] },
  { id: "indigo", labelKey: "color_indigo", fill: "systemIndigo", rgb: [88, 86, 214] },
]

const KIND_META: Record<string, { labelKey: string; icon: string; tint: Color }> = {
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
  address: { labelKey: "kind_address", icon: "house.fill", tint: "systemGreen" },
  ai: { labelKey: "kind_ai", icon: "sparkles", tint: "systemPurple" },
}

const STAGE_BG: DynamicShapeStyle = {
  light: "secondarySystemGroupedBackground",
  dark: "systemBackground",
}

const MOSAIC_PREVIEW_FILL: DynamicShapeStyle = {
  light: "rgba(92, 94, 108, 0.88)",
  dark: "rgba(68, 70, 84, 0.92)",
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
  light: "rgba(88, 86, 214, 0.12)",
  dark: "rgba(94, 92, 230, 0.22)",
}

const PURPLE_PILL_BG: DynamicShapeStyle = {
  light: "rgba(175, 82, 222, 0.12)",
  dark: "rgba(191, 90, 242, 0.22)",
}

const WARN_BANNER_BG: DynamicShapeStyle = {
  light: "rgba(255, 149, 0, 0.12)",
  dark: "rgba(255, 159, 10, 0.18)",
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

/** 把 ColorPicker 返回的颜色字符串（hex / rgb() / 关键词）转成 [r,g,b]。 */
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

function maskSnippet(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim()
  if (flat.length <= 4) return flat.slice(0, 1) + "••"
  const head = flat.slice(0, Math.min(3, Math.floor(flat.length / 3)))
  const tail = flat.slice(-Math.min(4, Math.floor(flat.length / 3)))
  return `${head} •••• ${tail}`
}

export function Screen({
  onClose,
  previewData,
  defaultPanel,
  initialImage,
  isShareExtension = false,
}: {
  onClose: () => void
  /** Static seed for layout previews; skips booting and photo access. */
  previewData?: { prep: PreparedImage; findings: Finding[] }
  defaultPanel?: "check" | "export"
  /** Image passed explicitly from Share Sheet / Shortcuts. */
  initialImage?: UIImage | null
  /** Running in-place inside the iOS Share Extension (`runInApp: false`). */
  isShareExtension?: boolean
}) {
  const [prep, setPrep] = useState<PreparedImage | null>(previewData?.prep ?? null)
  const [findings, setFindings] = useState<Finding[]>(previewData?.findings ?? [])
  const [style, setStyle] = useState<MaskStyle>("mosaic")
  const [colorIndex, setColorIndex] = useState(0)
  const [customColor, setCustomColor] = useState<Color>("#5856D6")
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<string>("")
  const [toastShown, setToastShown] = useState(false)
  const [aiNote, setAiNote] = useState("")

  const [showCheck, setShowCheck] = useState(defaultPanel === "check")
  const [showExport, setShowExport] = useState(defaultPanel === "export")
  const [expandedKinds, setExpandedKinds] = useState<Record<string, boolean>>({})
  const [peeking, setPeeking] = useState(false)

  // Cached baked output; invalidated whenever findings, style, or solid color changes.
  const [exportImage, setExportImage] = useState<UIImage | null>(null)

  const notify = useCallback((message: string) => {
    setToast(message)
    setToastShown(true)
    setTimeout(() => setToastShown(false), 2200)
  }, [])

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
      notify(t("generate_failed", { msg: String(e) }))
      return null
    }
  }, [prep, findings, style, currentSolidRgb, exportImage, notify])

  const load = useCallback(
    async (raw: UIImage) => {
      setShowCheck(false)
      setShowExport(false)
      setFindings([])
      setExpandedKinds({})
      setAiNote("")
      setExportImage(null)
      setBusy(t("status_recognizing"))
      try {
        const prepared = prepare(raw, isShareExtension ? SHARE_EXT_MAX_LONG_SIDE : undefined)
        setPrep(prepared)
        const lines = await readLines(prepared, LANGUAGES)
        const ruleFindings = findingsFromLines(lines)
        setFindings(ruleFindings)
        setBusy(null)

        // Skip heavy AI semantic pass in Share Extension when pixel count is already high.
        const skipAiForMemory = isShareExtension && prepared.width * prepared.height > 4_800_000
        if (!skipAiForMemory && lines.length > 0) {
          setAiNote(t("status_ai_scanning"))
          const hits = await scanWithAi(lines)
          if (hits.length > 0) {
            setFindings(prev => dedupe(prev.concat(findingsFromAi(lines, hits))))
            setAiNote(t("status_ai_added", { n: hits.length }))
            setTimeout(() => setAiNote(""), 1800)
          } else {
            setAiNote("")
          }
        }
      } catch (e) {
        setBusy(null)
        setAiNote("")
        notify(t("recognize_failed", { msg: String(e) }))
      }
    },
    [isShareExtension, notify],
  )

  // Only load automatically when an image was explicitly passed in (e.g. Share Sheet / Shortcuts).
  useEffect(() => {
    if (previewData != null || initialImage == null) return
    void load(initialImage)
  }, [load, initialImage, previewData])

  const toggleOne = useCallback((id: string) => {
    hapticLight()
    setExportImage(null)
    setFindings(prev => prev.map(f => (f.id === id ? { ...f, enabled: !f.enabled } : f)))
  }, [])

  const setOne = useCallback((id: string, on: boolean) => {
    hapticLight()
    setExportImage(null)
    setFindings(prev => prev.map(f => (f.id === id ? { ...f, enabled: on } : f)))
  }, [])

  const setKind = useCallback((kind: string, on: boolean) => {
    hapticLight()
    setExportImage(null)
    setFindings(prev => prev.map(f => (f.kind === kind ? { ...f, enabled: on } : f)))
  }, [])

  const setAll = useCallback((on: boolean) => {
    hapticMedium()
    setExportImage(null)
    setFindings(prev => prev.map(f => ({ ...f, enabled: on })))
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
      // Defer pixel baking slightly so the sheet slides up smoothly first.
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

  const solidFill: Color = colorIndex < 0 ? customColor : COLORS[colorIndex].fill

  function renderMaskOverlay(f: Finding, k: number, ox: number, oy: number) {
    const w = Math.max(6, f.rect.width * k)
    const h = Math.max(6, f.rect.height * k)
    const rx = Math.min(5, Math.max(3, Math.round(h * 0.22)))
    const cx = ox + f.rect.x * k + w / 2
    const cy = oy + f.rect.y * k + h / 2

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
          onTapGesture={() => toggleOne(f.id)}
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
          stroke="separator"
          frame={{ width: w, height: h }}
          position={{ x: cx, y: cy }}
          onTapGesture={() => toggleOne(f.id)}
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
          stroke="separator"
          frame={{ width: w, height: h }}
          position={{ x: cx, y: cy }}
          onTapGesture={() => toggleOne(f.id)}
        />
      )
    }

    return (
      <RoundedRectangle
        key={f.id}
        cornerRadius={rx}
        style="continuous"
        fill={MOSAIC_PREVIEW_FILL}
        stroke={{ shapeStyle: "rgba(255, 255, 255, 0.28)", strokeStyle: { lineWidth: 0.8, dash: [3, 2] } }}
        frame={{ width: w, height: h }}
        position={{ x: cx, y: cy }}
        onTapGesture={() => toggleOne(f.id)}
      />
    )
  }

  function renderEmptyState(size: { width: number; height: number }) {
    return (
      <VStack
        spacing={20}
        padding={{ horizontal: 28 }}
        frame={{ width: size.width, height: size.height }}
      >
        <Spacer />

        <ZStack frame={{ width: 84, height: 84 }}>
          <RoundedRectangle
            cornerRadius={24}
            style="continuous"
            fill="systemIndigo"
            frame={{ width: 78, height: 78 }}
            shadow={{ color: "rgba(88, 86, 214, 0.30)", radius: 14, y: 6 }}
          />
          <Image systemName="eye.slash.fill" font="title" foregroundStyle="white" />
          <ZStack
            frame={{ width: 28, height: 28 }}
            position={{ x: 68, y: 68 }}
          >
            <Circle fill="systemGreen" frame={{ width: 26, height: 26 }} />
            <Image systemName="lock.fill" font="caption2" fontWeight="bold" foregroundStyle="white" />
          </ZStack>
        </ZStack>

        <VStack spacing={8}>
          <Text font="title3" fontWeight="bold" foregroundStyle="label" multilineTextAlignment="center">
            {t("empty_title")}
          </Text>
          <Text font="subheadline" foregroundStyle="secondaryLabel" multilineTextAlignment="center">
            {t("empty_hint")}
          </Text>
        </VStack>

        <VStack spacing={10} padding={{ top: 4 }} frame={{ maxWidth: 300 }}>
          {!isShareExtension ? (
            <Button
              action={chooseImage}
              buttonStyle="borderedProminent"
              buttonBorderShape="capsule"
              controlSize="large"
              tint="systemIndigo"
            >
              <HStack spacing={8} frame={{ maxWidth: "infinity", height: 22 }}>
                <Image systemName="photo.badge.plus" font="subheadline" fontWeight="semibold" />
                <Text font="body" fontWeight="semibold" lineLimit={1}>{t("pick_photo")}</Text>
              </HStack>
            </Button>
          ) : null}

          <Button
            action={pasteImage}
            buttonStyle={isShareExtension ? "borderedProminent" : "bordered"}
            buttonBorderShape="capsule"
            controlSize="large"
            tint="systemIndigo"
          >
            <HStack spacing={8} frame={{ maxWidth: "infinity", height: 22 }}>
              <Image systemName="doc.on.clipboard" font="subheadline" fontWeight="semibold" />
              <Text font="body" fontWeight="semibold" lineLimit={1}>{t("paste")}</Text>
            </HStack>
          </Button>

          {!isShareExtension ? (
            <Button
              title={t("source_latest")}
              systemImage="sparkles.rectangle.stack"
              action={loadLatest}
              buttonStyle="borderless"
              tint="systemIndigo"
              padding={{ top: 4 }}
            />
          ) : null}
        </VStack>

        <Spacer />

        <HStack spacing={5} padding={{ bottom: 12 }}>
          <Image systemName="sparkles" font="caption" foregroundStyle="tertiaryLabel" />
          <Text font="caption" foregroundStyle="tertiaryLabel">
            {t("empty_share_tip")}
          </Text>
        </HStack>
      </VStack>
    )
  }

  function renderCanvas(size: { width: number; height: number }) {
    if (prep == null) {
      return renderEmptyState(size)
    }

    const insetX = 20
    const insetY = 14
    const availW = Math.max(40, size.width - insetX * 2)
    const availH = Math.max(40, size.height - insetY * 2)
    const k = Math.min(availW / prep.width, availH / prep.height)
    const dispW = prep.width * k
    const dispH = prep.height * k
    const ox = (size.width - dispW) / 2
    const oy = (size.height - dispH) / 2

    return (
      <ZStack frame={{ width: size.width, height: size.height }}>
        <Image
          image={prep.image}
          resizable={true}
          frame={{ width: dispW, height: dispH }}
          clipShape={{ type: "rect", cornerRadius: 14, style: "continuous" }}
          overlay={
            <RoundedRectangle
              cornerRadius={14}
              style="continuous"
              fill="clear"
              stroke="separator"
            />
          }
          shadow={{ color: "rgba(0, 0, 0, 0.20)", radius: 16, y: 6 }}
          position={{ x: size.width / 2, y: size.height / 2 }}
          onLongPressGesture={{
            onPressingChanged: (pressed: boolean) => setPeeking(pressed),
            perform: () => {},
          }}
        />

        {peeking ? null : findings.map(f => renderMaskOverlay(f, k, ox, oy))}
      </ZStack>
    )
  }

  function wrapStatusCapsule(content: JSX.Element, highlightPeek = false) {
    if (highlightPeek) {
      return (
        <HStack
          spacing={6}
          padding={{ horizontal: 14, vertical: 7 }}
          background={{ style: "systemOrange", shape: "capsule" }}
          shadow={{ color: "rgba(0, 0, 0, 0.18)", radius: 8, y: 3 }}
        >
          {content}
        </HStack>
      )
    }

    if (SUPPORTS_GLASS) {
      return (
        <HStack
          spacing={6}
          padding={{ horizontal: 14, vertical: 7 }}
          glassEffect={{ glass: UIGlass.regular().interactive(false), shape: "capsule" }}
        >
          {content}
        </HStack>
      )
    }

    return (
      <HStack
        spacing={6}
        padding={{ horizontal: 14, vertical: 7 }}
        background={{ style: "ultraThinMaterial", shape: "capsule" }}
        overlay={<Capsule fill="clear" stroke="separator" />}
      >
        {content}
      </HStack>
    )
  }

  function renderTopBar() {
    if (prep == null && busy == null) return null

    if (peeking) {
      return (
        <HStack frame={{ maxWidth: "infinity" }} padding={{ top: 4, bottom: 2 }}>
          <Spacer />
          {wrapStatusCapsule(
            <>
              <Image systemName="eye.fill" font="caption" fontWeight="semibold" foregroundStyle="black" />
              <Text font="footnote" fontWeight="semibold" foregroundStyle="black" lineLimit={1}>
                {t("status_original")}
              </Text>
            </>,
            true,
          )}
          <Spacer />
        </HStack>
      )
    }

    if (busy != null) {
      return (
        <HStack frame={{ maxWidth: "infinity" }} padding={{ top: 4, bottom: 2 }}>
          <Spacer />
          {wrapStatusCapsule(
            <>
              <ProgressView progressViewStyle="circular" scaleEffect={0.75} />
              <Text font="footnote" fontWeight="medium" foregroundStyle="label" lineLimit={1}>
                {busy}
              </Text>
            </>,
          )}
          <Spacer />
        </HStack>
      )
    }

    if (aiNote.length > 0) {
      return (
        <HStack frame={{ maxWidth: "infinity" }} padding={{ top: 4, bottom: 2 }}>
          <Spacer />
          {wrapStatusCapsule(
            <>
              <Image systemName="sparkles" font="caption" foregroundStyle="systemPurple" />
              <Text font="footnote" fontWeight="medium" foregroundStyle="label" lineLimit={1}>
                {aiNote}
              </Text>
            </>,
          )}
          <Spacer />
        </HStack>
      )
    }

    if (findings.length > 0) {
      return (
        <HStack frame={{ maxWidth: "infinity" }} padding={{ top: 4, bottom: 2 }}>
          <Spacer />
          {wrapStatusCapsule(
            <>
              <Image
                systemName="checkmark.shield.fill"
                font="caption"
                foregroundStyle={isShareExtension ? "systemGreen" : "systemIndigo"}
              />
              <Text font="footnote" fontWeight="medium" foregroundStyle="label" lineLimit={1} monospacedDigit={true}>
                {isShareExtension
                  ? t("status_ext_ready", { on: enabled })
                  : t("status_count", { on: enabled })}
              </Text>
              {!isShareExtension ? (
                <Text font="caption" foregroundStyle="tertiaryLabel" lineLimit={1}>
                  {t("status_peek_hint")}
                </Text>
              ) : null}
            </>,
          )}
          <Spacer />
        </HStack>
      )
    }

    return (
      <HStack frame={{ maxWidth: "infinity" }} padding={{ top: 4, bottom: 2 }}>
        <Spacer />
        {wrapStatusCapsule(
          <>
            <Image systemName="checkmark.circle" font="caption" foregroundStyle="secondaryLabel" />
            <Text font="footnote" foregroundStyle="secondaryLabel" lineLimit={1}>
              {t("status_none_found")}
            </Text>
          </>,
        )}
        <Spacer />
      </HStack>
    )
  }

  function renderDockContent() {
    return (
      <VStack spacing={10} padding={12} frame={{ maxWidth: "infinity" }}>
        {style === "solid" ? (
          <HStack spacing={10} frame={{ maxWidth: "infinity" }} padding={{ horizontal: 2 }}>
            <Text font="footnote" fontWeight="medium" foregroundStyle="secondaryLabel">
              {t("color_label")}
            </Text>
            <Spacer />
            {COLORS.map((item, index) => {
              const selected = colorIndex === index
              return (
                <ZStack
                  key={item.id}
                  frame={{ width: 32, height: 32 }}
                  contentShape="rect"
                  accessibilityLabel={t(item.labelKey)}
                  onTapGesture={() => {
                    hapticLight()
                    setExportImage(null)
                    setColorIndex(index)
                  }}
                >
                  <Circle
                    fill="clear"
                    stroke={
                      selected
                        ? { shapeStyle: "systemIndigo", strokeStyle: { lineWidth: 2 } }
                        : "separator"
                    }
                    frame={{ width: 30, height: 30 }}
                  />
                  <Circle
                    fill={item.fill}
                    stroke="separator"
                    frame={{ width: 22, height: 22 }}
                  />
                </ZStack>
              )
            })}
            <ColorPicker
              title=""
              supportsOpacity={false}
              value={customColor}
              onChanged={color => {
                setExportImage(null)
                setCustomColor(color)
                setColorIndex(-1)
              }}
            />
          </HStack>
        ) : null}

        <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
          <Picker
            title={t("style_label")}
            value={style}
            onChanged={(value: string) => {
              hapticLight()
              setExportImage(null)
              setStyle(value as MaskStyle)
            }}
            pickerStyle="segmented"
          >
            {STYLES.map(item => (
              <Text key={item.id} tag={item.id}>{t(item.titleKey)}</Text>
            ))}
          </Picker>

          <ZStack
            frame={{ width: 40, height: 32 }}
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

        <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
          <Button
            action={doQuickCopy}
            buttonStyle="bordered"
            buttonBorderShape="capsule"
            controlSize="large"
            tint="systemIndigo"
            disabled={prep == null || enabled === 0}
          >
            <HStack spacing={5} padding={{ horizontal: 6 }} frame={{ height: 22 }}>
              <Image systemName="doc.on.doc" font="subheadline" fontWeight="semibold" />
              <Text font="subheadline" fontWeight="semibold" lineLimit={1}>
                {isShareExtension ? t("copy_done") : t("copy")}
              </Text>
            </HStack>
          </Button>

          <Button
            action={isShareExtension ? doQuickSaveInExt : openExport}
            buttonStyle="borderedProminent"
            buttonBorderShape="capsule"
            controlSize="large"
            tint="systemIndigo"
            disabled={prep == null || enabled === 0}
          >
            <HStack spacing={6} frame={{ maxWidth: "infinity", height: 22 }}>
              <Image
                systemName={isShareExtension ? "square.and.arrow.down" : "square.and.arrow.up"}
                font="subheadline"
                fontWeight="semibold"
              />
              <Text font="body" fontWeight="semibold" lineLimit={1} monospacedDigit={true}>
                {enabled > 0
                  ? isShareExtension
                    ? t("save_ext_count", { n: enabled })
                    : t("export_count", { n: enabled })
                  : t("export")}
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
              glassEffect={{
                glass: UIGlass.regular(),
                shape: { type: "rect", cornerRadius: 26, style: "continuous" },
              }}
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
          background={{
            style: "regularMaterial",
            shape: { type: "rect", cornerRadius: 26, style: "continuous" },
          }}
          overlay={
            <RoundedRectangle
              cornerRadius={26}
              style="continuous"
              fill="clear"
              stroke="separator"
            />
          }
          shadow={{ color: "rgba(0, 0, 0, 0.14)", radius: 14, y: 4 }}
        >
          {renderDockContent()}
        </VStack>
      </VStack>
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
                  {t("check_sub")}
                </Text>
              </VStack>

              {findings.length > 0 ? (
                <Button
                  title={allOn ? t("uncover_all") : t("cover_all")}
                  action={() => setAll(!allOn)}
                  buttonStyle="bordered"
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
                            : maskSnippet(group.items[0]?.text ?? "")}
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
    const maxSide = 188
    const ratio = prep == null ? 0.72 : prep.height / prep.width
    const thumbW = ratio > 1 ? Math.round(maxSide / ratio) : maxSide
    const thumbH = Math.round(thumbW * ratio)
    const risky = style !== "solid"

    return (
      <NavigationStack>
        <ScrollView
          navigationTitle={t("export_title")}
          navigationBarTitleDisplayMode="inline"
          background={
            <Rectangle
              fill="systemGroupedBackground"
              ignoresSafeArea={{ regions: "container", edges: "vertical" }}
            />
          }
          presentationDetents={[540, "large"] as any}
          presentationDragIndicator="visible"
          toolbar={{
            confirmationAction: (
              <Button title={t("done")} action={() => setShowExport(false)} fontWeight="semibold" />
            ),
          }}
        >
          <VStack
            spacing={16}
            padding={{ horizontal: 20, top: 8, bottom: 20 }}
            frame={{ maxWidth: "infinity" }}
          >
            <VStack
              spacing={14}
              padding={16}
              frame={{ maxWidth: "infinity" }}
              background={{
                style: "secondarySystemGroupedBackground",
                shape: { type: "rect", cornerRadius: 20, style: "continuous" },
              }}
            >
              <ZStack
                frame={{ maxWidth: "infinity", minHeight: 196 }}
                padding={{ vertical: 8 }}
                background={{
                  style: STAGE_BG,
                  shape: { type: "rect", cornerRadius: 14, style: "continuous" },
                }}
              >
                {exportImage != null ? (
                  <Image
                    image={exportImage}
                    resizable={true}
                    frame={{ width: thumbW, height: thumbH }}
                    clipShape={{ type: "rect", cornerRadius: 8, style: "continuous" }}
                    overlay={
                      <RoundedRectangle cornerRadius={8} style="continuous" fill="clear" stroke="separator" />
                    }
                    shadow={{ color: "rgba(0, 0, 0, 0.18)", radius: 8, y: 3 }}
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
                <ZStack frame={{ width: 34, height: 34 }}>
                  <RoundedRectangle
                    cornerRadius={9}
                    style="continuous"
                    fill={INDIGO_PILL_BG}
                    frame={{ width: 34, height: 34 }}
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
                  padding={{ horizontal: 12, vertical: 9 }}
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

            <VStack spacing={10} frame={{ maxWidth: "infinity" }}>
              <Button
                action={doSave}
                buttonStyle="borderedProminent"
                buttonBorderShape="capsule"
                controlSize="large"
                tint="systemIndigo"
                disabled={exportImage == null}
              >
                <HStack spacing={8} frame={{ maxWidth: "infinity", height: 22 }}>
                  <Image systemName="square.and.arrow.down" font="subheadline" fontWeight="semibold" />
                  <Text font="body" fontWeight="semibold" lineLimit={1}>{t("save_photos")}</Text>
                </HStack>
              </Button>

              <Button
                action={doShare}
                buttonStyle="bordered"
                buttonBorderShape="capsule"
                controlSize="large"
                tint="systemIndigo"
                disabled={exportImage == null}
              >
                <HStack spacing={8} frame={{ maxWidth: "infinity", height: 22 }}>
                  <Image systemName="square.and.arrow.up" font="subheadline" fontWeight="semibold" />
                  <Text font="body" fontWeight="semibold" lineLimit={1}>{t("share")}</Text>
                </HStack>
              </Button>
            </VStack>
          </VStack>
        </ScrollView>
      </NavigationStack>
    )
  }

  const topPill = renderTopBar()
  const bottomDock = renderBottomBar()

  const trailingItems: JSX.Element[] = []
  if (!isShareExtension) {
    trailingItems.push(
      <Menu key="source-menu" title={t("source_menu")} systemImage="photo.badge.plus">
        <Button title={t("source_library")} systemImage="photo.on.rectangle" action={chooseImage} />
        <Button title={t("source_paste")} systemImage="doc.on.clipboard" action={pasteImage} />
        <Button title={t("source_latest")} systemImage="sparkles.rectangle.stack" action={loadLatest} />
      </Menu>,
    )
  }
  if (prep != null) {
    trailingItems.push(
      <Button
        key="check-btn"
        action={() => setShowCheck(true)}
        tint="systemIndigo"
        accessibilityLabel={t("checklist")}
      >
        <HStack spacing={4}>
          <Image systemName="checklist" font="subheadline" fontWeight="semibold" />
          {findings.length > 0 ? (
            <Text font="subheadline" fontWeight="semibold" monospacedDigit={true}>
              {`${enabled}/${findings.length}`}
            </Text>
          ) : null}
        </HStack>
      </Button>,
    )
  }

  return (
    <VStack
      spacing={0}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      background={
        <Rectangle
          fill={STAGE_BG}
          ignoresSafeArea={{ regions: "container", edges: "vertical" }}
        />
      }
      navigationTitle={t("app_name")}
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        topBarLeading: isShareExtension ? (
          <Button title={t("done")} action={onClose} fontWeight="semibold" />
        ) : (
          <Button action={onClose} buttonStyle="plain" accessibilityLabel={t("close")}>
            <Image systemName="xmark" font="subheadline" fontWeight="semibold" />
          </Button>
        ),
        topBarTrailing: trailingItems,
      }}
      sheet={[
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
        ...(topPill != null ? { top: { spacing: 0, content: topPill } } : {}),
        ...(bottomDock != null ? { bottom: { spacing: 0, content: bottomDock } } : {}),
      }}
    >
      <GeometryReader>{({ size }) => renderCanvas(size)}</GeometryReader>
    </VStack>
  )
}

export default function App({
  initialImage,
  isShareExtension = false,
}: {
  initialImage?: UIImage | null
  isShareExtension?: boolean
}) {
  const dismiss = Navigation.useDismiss()
  return (
    <NavigationStack>
      <Screen
        onClose={dismiss}
        initialImage={initialImage}
        isShareExtension={isShareExtension}
      />
    </NavigationStack>
  )
}
