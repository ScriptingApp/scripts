import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  Navigation,
  NavigationStack,
  VStack,
  HStack,
  ZStack,
  Image,
  Rectangle,
  Capsule,
  Text,
  Spacer,
  GeometryReader,
  Button,
  Toggle,
  Picker,
  ColorPicker,
  List,
  Section,
} from "scripting"

import { prepare, readLines, type PreparedImage } from "./lib/ocr"
import { findingsFromLines, findingsFromAi, dedupe, enabledCount } from "./lib/findings"
import { scanWithAi } from "./lib/semantic"
import { renderMasked } from "./lib/render"
import { latestScreenshot, pickFromLibrary, fromClipboard, saveToPhotos, shareImage } from "./lib/intake"
import { t } from "./lib/i18n"
import type { Finding, MaskStyle } from "./lib/types"

const LANGUAGES = ["zh-Hans", "zh-Hant", "en-US"]

const STYLES: { id: MaskStyle; titleKey: string }[] = [
  { id: "mosaic", titleKey: "style_mosaic" },
  { id: "solid", titleKey: "style_solid" },
  { id: "blur", titleKey: "style_blur" },
]

const COLORS: { id: string; fill: any; ink: any; rgb: [number, number, number] }[] = [
  { id: "black", fill: "black", ink: "white", rgb: [0, 0, 0] },
  { id: "white", fill: "white", ink: "black", rgb: [255, 255, 255] },
  { id: "gray", fill: "systemGray", ink: "white", rgb: [60, 60, 67] },
  { id: "blue", fill: "systemBlue", ink: "white", rgb: [0, 122, 255] },
]

const KIND_META: Record<string, { labelKey: string; icon: string }> = {
  phone: { labelKey: "kind_phone", icon: "phone.fill" },
  idCard: { labelKey: "kind_idCard", icon: "person.text.rectangle" },
  bankCard: { labelKey: "kind_bankCard", icon: "creditcard.fill" },
  email: { labelKey: "kind_email", icon: "envelope.fill" },
  url: { labelKey: "kind_url", icon: "link" },
  ip: { labelKey: "kind_ip", icon: "network" },
  code: { labelKey: "kind_code", icon: "number" },
  plate: { labelKey: "kind_plate", icon: "car.fill" },
  otp: { labelKey: "kind_otp", icon: "lock.shield.fill" },
  secret: { labelKey: "kind_secret", icon: "key.fill" },
  name: { labelKey: "kind_name", icon: "person.fill" },
  address: { labelKey: "kind_address", icon: "house.fill" },
  ai: { labelKey: "kind_ai", icon: "sparkles" },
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

export function Screen({
  onClose,
  previewData,
  defaultPanel,
  initialImage,
}: {
  onClose: () => void
  /** Static seed for layout previews; skips booting and photo access. */
  previewData?: { prep: PreparedImage; findings: Finding[] }
  defaultPanel?: "check" | "export"
  /** Image passed from the Share Sheet / Shortcuts; overrides the auto-loaded latest screenshot. */
  initialImage?: UIImage | null
}) {
  const [prep, setPrep] = useState<PreparedImage | null>(previewData?.prep ?? null)
  const [findings, setFindings] = useState<Finding[]>(previewData?.findings ?? [])
  const [style, setStyle] = useState<MaskStyle>("mosaic")
  const [colorIndex, setColorIndex] = useState(0)
  const [customColor, setCustomColor] = useState<any>("#000000")
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<string>("")
  const [toastShown, setToastShown] = useState(false)
  const [aiNote, setAiNote] = useState("")

  const [showCheck, setShowCheck] = useState(defaultPanel === "check")
  const [showExport, setShowExport] = useState(defaultPanel === "export")
  const [peeking, setPeeking] = useState(false)

  // The baked image is produced once, when the export sheet opens.
  const [exportImage, setExportImage] = useState<UIImage | null>(null)

  const notify = useCallback((message: string) => {
    setToast(message)
    setToastShown(true)
    setTimeout(() => setToastShown(false), 2000)
  }, [])

  const load = useCallback(
    async (raw: UIImage) => {
      setShowCheck(false)
      setShowExport(false)
      setFindings([])
      setAiNote("")
      setExportImage(null)
      setBusy(t("status_recognizing"))
      try {
        const prepared = prepare(raw)
        setPrep(prepared)
        const lines = await readLines(prepared, LANGUAGES)
        const ruleFindings = findingsFromLines(lines)
        setFindings(ruleFindings)
        setBusy(null)

        setAiNote(t("status_ai_scanning"))
        const hits = await scanWithAi(lines)
        if (hits.length > 0) {
          setFindings(prev => dedupe(prev.concat(findingsFromAi(lines, hits))))
          setAiNote(t("status_ai_added", { n: hits.length }))
          setTimeout(() => setAiNote(""), 1800)
        } else {
          setAiNote("")
        }
      } catch (e) {
        setBusy(null)
        setAiNote("")
        notify(t("recognize_failed", { msg: String(e) }))
      }
    },
    [notify],
  )

  useEffect(() => {
    if (previewData != null) return
    let cancelled = false
    async function boot() {
      if (initialImage != null) {
        await load(initialImage)
        return
      }
      setBusy(t("status_loading"))
      const recent = await latestScreenshot()
      if (cancelled) return
      if (recent != null) await load(recent)
      else {
        setBusy(null)
        notify(t("no_screenshot"))
      }
    }
    void boot()
    return () => {
      cancelled = true
    }
  }, [load, notify, initialImage])

  const toggleOne = useCallback((id: string) => {
    setExportImage(null)
    setFindings(prev => prev.map(f => (f.id === id ? { ...f, enabled: !f.enabled } : f)))
  }, [])

  const setKind = useCallback((kind: string, on: boolean) => {
    setExportImage(null)
    setFindings(prev => prev.map(f => (f.kind === kind ? { ...f, enabled: on } : f)))
  }, [])

  const setAll = useCallback((on: boolean) => {
    setExportImage(null)
    setFindings(prev => prev.map(f => ({ ...f, enabled: on })))
  }, [])

  const chooseImage = useCallback(async () => {
    const picked = await pickFromLibrary()
    if (picked != null) await load(picked)
  }, [load])

  const pasteImage = useCallback(async () => {
    const pasted = await fromClipboard()
    if (pasted != null) await load(pasted)
    else notify(t("clipboard_empty"))
  }, [load, notify])

  const openExport = useCallback(() => {
    if (prep == null || enabledCount(findings) === 0) {
      notify(t("nothing_selected"))
      return
    }
    setShowExport(true)
    if (exportImage == null) {
      // Defer the heavy pixel pass so the sheet slides up first.
      setTimeout(() => {
        try {
          const rgb: [number, number, number] = colorIndex < 0 ? parseColorToRgb(customColor) : COLORS[colorIndex].rgb
          setExportImage(renderMasked(prep, findings, style, rgb))
        } catch (e) {
          notify(t("generate_failed", { msg: String(e) }))
          setShowExport(false)
        }
      }, 80)
    }
  }, [prep, findings, style, colorIndex, customColor, exportImage, notify])

  const doSave = useCallback(async () => {
    if (exportImage == null) return
    const ok = await saveToPhotos(exportImage)
    if (ok) {
      setShowExport(false)
      notify(t("saved"))
    } else {
      notify(t("save_failed"))
    }
  }, [exportImage, notify])

  const doShare = useCallback(async () => {
    if (exportImage == null) return
    const ok = await shareImage(exportImage)
    if (!ok) notify(t("share_cancelled"))
  }, [exportImage, notify])

  const groups = useMemo(() => {
    const order: string[] = []
    const map: Record<string, { kind: string; total: number; on: number }> = {}
    for (const f of findings) {
      if (map[f.kind] == null) {
        map[f.kind] = { kind: f.kind, total: 0, on: 0 }
        order.push(f.kind)
      }
      map[f.kind].total++
      if (f.enabled) map[f.kind].on++
    }
    return order.map(kind => map[kind])
  }, [findings])

  const enabled = enabledCount(findings)
  const allOn = findings.length > 0 && enabled === findings.length
  const status =
    busy != null
      ? busy
      : peeking
        ? t("status_original")
        : aiNote.length > 0
          ? aiNote
          : findings.length > 0
            ? t("status_count", { on: enabled, total: findings.length })
            : null

  function overlayFill(f: Finding): any {
    if (!f.enabled) return "clear"
    if (style === "solid") return colorIndex < 0 ? customColor : COLORS[colorIndex].fill
    if (style === "blur") return "systemGray4"
    return "systemGray3"
  }

  function renderCanvas(size: { width: number; height: number }) {
    if (prep == null) {
      return (
        <VStack spacing={12} frame={{ width: size.width, height: size.height }}>
          <Spacer />
          <Image systemName="photo.on.rectangle.angled" font="largeTitle" foregroundStyle="tertiaryLabel" />
          <Text font="headline" foregroundStyle="label">{t("empty_title")}</Text>
          <Text font="footnote" foregroundStyle="secondaryLabel" multilineTextAlignment="center">
            {t("empty_hint")}
          </Text>
          <HStack spacing={10} padding={{ top: 6 }}>
            <Button title={t("pick_photo")} action={chooseImage} buttonStyle="bordered" />
            <Button title={t("paste")} action={pasteImage} buttonStyle="bordered" />
          </HStack>
          <Spacer />
        </VStack>
      )
    }

    const inset = 24
    const k = Math.min((size.width - inset * 2) / prep.width, (size.height - inset * 2) / prep.height)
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
          position={{ x: size.width / 2, y: size.height / 2 }}
          onLongPressGesture={{
            onPressingChanged: (pressed: boolean) => setPeeking(pressed),
            perform: () => {},
          }}
        />

        {peeking
          ? null
          : findings.map(f => {
              const w = Math.max(2, f.rect.width * k)
              const h = Math.max(2, f.rect.height * k)
              return (
                <Rectangle
                  key={f.id}
                  fill={overlayFill(f)}
                  opacity={f.enabled && style !== "solid" ? 0.9 : 1}
                  stroke={(f.enabled ? "clear" : "systemOrange") as any}
                  frame={{ width: w, height: h }}
                  position={{ x: ox + f.rect.x * k + w / 2, y: oy + f.rect.y * k + h / 2 }}
                  onTapGesture={() => toggleOne(f.id)}
                />
              )
            })}
      </ZStack>
    )
  }

  function checkSheet() {
    return (
      <List
        listStyle="insetGroup"
        presentationDetents={["medium", "large"] as any}
        presentationDragIndicator="visible"
      >
        <Section>
          <VStack spacing={4} padding={{ top: 4, bottom: 4 }}>
            <Text font="title2" fontWeight="bold" foregroundStyle="label">
              {t("check_summary", { on: enabled, total: findings.length })}
            </Text>
            <Text font="footnote" foregroundStyle="secondaryLabel">
              {t("check_hint")}
            </Text>
          </VStack>
        </Section>

        {groups.length > 0 ? (
          <Section header={<Text>{t("check_section")}</Text>}>
            {groups.map(group => {
              const meta = KIND_META[group.kind] ?? { labelKey: group.kind, icon: "questionmark" }
              return (
                <Toggle
                  key={group.kind}
                  value={group.on > 0}
                  onChanged={value => setKind(group.kind, value)}
                >
                  <HStack spacing={12}>
                    <Image systemName={meta.icon} font="body" frame={{ width: 26 }} />
                    <VStack spacing={1} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                      <Text font="body" foregroundStyle="label">{t(meta.labelKey)}</Text>
                      <Text font="caption" foregroundStyle="tertiaryLabel">
                        {group.total > 1
                          ? t("group_sub", { on: group.on, total: group.total })
                          : shortText(findings.find(f => f.kind === group.kind)?.text ?? "", 20)}
                      </Text>
                    </VStack>
                  </HStack>
                </Toggle>
              )
            })}
          </Section>
        ) : (
          <Section>
            <Text font="footnote" foregroundStyle="secondaryLabel">{t("check_none")}</Text>
          </Section>
        )}

        <Section>
          <Button
            title={allOn ? t("uncover_all") : t("cover_all")}
            action={() => setAll(!allOn)}
            buttonStyle="borderless"
          />
        </Section>
      </List>
    )
  }

  function exportSheet() {
    const maxSide = 220
    const ratio = prep == null ? 0.72 : prep.height / prep.width
    const thumbW = ratio > 1 ? Math.round(maxSide / ratio) : maxSide
    const thumbH = Math.round(thumbW * ratio)
    const risky = style !== "solid"

    return (
      <VStack
        spacing={0}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        background="systemGroupedBackground"
        presentationDetents={["medium"] as any}
        presentationDragIndicator="visible"
      >
        <VStack spacing={14} padding={{ horizontal: 20, top: 12, bottom: 28 }} frame={{ maxWidth: "infinity" }}>
          <VStack spacing={6}>
            <Text font="headline" fontWeight="semibold" foregroundStyle="label">{t("export_title")}</Text>
            <Text font="footnote" foregroundStyle="secondaryLabel">
              {t("export_meta", { n: enabled })}
            </Text>
          </VStack>

          <VStack
            spacing={8}
            frame={{ maxWidth: "infinity" }}
            background={{ style: "secondarySystemGroupedBackground", shape: { type: "rect", cornerRadius: 16 } }}
            padding={{ vertical: 16 }}
          >
            {exportImage != null ? (
              <Image
                image={exportImage}
                resizable={true}
                frame={{ width: thumbW, height: thumbH }}
                clipShape={{ type: "rect", cornerRadius: 8 }}
              />
            ) : (
              <VStack spacing={10} frame={{ width: thumbW, height: Math.min(thumbH, 240) }}>
                <Spacer />
                <Text font="footnote" foregroundStyle="secondaryLabel">{t("generating")}</Text>
                <Spacer />
              </VStack>
            )}
            {risky && exportImage != null ? (
              <HStack spacing={6} padding={{ horizontal: 16 }}>
                <Image systemName="exclamationmark.triangle.fill" font="caption" foregroundStyle="systemOrange" />
                <Text font="caption" foregroundStyle="secondaryLabel" frame={{ maxWidth: "infinity", alignment: "leading" }}>
                  {t("risky_hint")}
                </Text>
              </HStack>
            ) : null}
          </VStack>

          <VStack spacing={10} frame={{ maxWidth: "infinity" }}>
            <Button
              title={t("save_photos")}
              systemImage="square.and.arrow.down"
              action={doSave}
              buttonStyle="borderedProminent"
              frame={{ maxWidth: "infinity", height: 50 }}
              disabled={exportImage == null}
            />
            <Button
              title={t("share")}
              systemImage="square.and.arrow.up"
              action={doShare}
              buttonStyle="bordered"
              frame={{ maxWidth: "infinity", height: 50 }}
              disabled={exportImage == null}
            />
          </VStack>
        </VStack>
      </VStack>
    )
  }

  function renderTopBar() {
    if (status == null) return <></>
    return (
      <HStack frame={{ maxWidth: "infinity" }}>
        <Spacer />
        <Text
          font="subheadline"
          fontWeight="medium"
          foregroundStyle="label"
          padding={{ horizontal: 14, vertical: 6 }}
          glassEffect={{ glass: UIGlass.regular().interactive(false), shape: "capsule" }}
          lineLimit={1}
        >
          {status}
        </Text>
        <Spacer />
      </HStack>
    )
  }

  function renderBottomBar() {
    return (
      <VStack spacing={10} frame={{ maxWidth: "infinity" }} padding={{ horizontal: 16, top: 8, bottom: 4 }}>
        {style === "solid" ? (
          <HStack spacing={12} frame={{ maxWidth: "infinity" }}>
            <Text font="footnote" foregroundStyle="secondaryLabel">{t("color_label")}</Text>
            {COLORS.map((item, index) => {
              const selected = colorIndex === index
              return (
                <ZStack
                  key={item.id}
                  frame={{ width: 32, height: 32 }}
                  onTapGesture={() => {
                    setExportImage(null)
                    setColorIndex(index)
                  }}
                >
                  <Capsule
                    fill="clear"
                    stroke={
                      selected
                        ? ({ shapeStyle: "systemTeal", strokeStyle: { lineWidth: 2 } } as any)
                        : "separator"
                    }
                    frame={{ width: 32, height: 32 }}
                  />
                  <Capsule fill={item.fill} frame={{ width: 24, height: 24 }} />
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
            <Spacer />
          </HStack>
        ) : null}

        <Picker
          title={t("style_label")}
          value={style}
          onChanged={(value: string) => {
            setExportImage(null)
            setStyle(value as MaskStyle)
          }}
          pickerStyle="segmented"
        >
          {STYLES.map(item => (
            <Text key={item.id} tag={item.id}>{t(item.titleKey)}</Text>
          ))}
        </Picker>

        <Button
          action={openExport}
          buttonStyle="borderedProminent"
          buttonBorderShape="capsule"
          controlSize="large"
          tint="systemTeal"
          frame={{ maxWidth: "infinity" }}
          disabled={prep == null || enabled === 0}
        >
          <HStack>
            <Spacer />
            <Text font="body" fontWeight="semibold">{t("export")}</Text>
            <Spacer />
          </HStack>
        </Button>
      </VStack>
    )
  }

  return (
    <VStack
      spacing={0}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      background="systemBackground"
      navigationTitle={t("app_name")}
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        topBarLeading: (
          <Button action={onClose} buttonStyle="plain">
            <Image systemName="xmark" font="subheadline" fontWeight="semibold" />
          </Button>
        ),
        topBarTrailing: [
          <Button title={t("change_photo")} systemImage="photo.on.rectangle" action={chooseImage} buttonStyle="borderless" />,
          <Button
            title={t("checklist")}
            systemImage="checklist"
            action={() => setShowCheck(true)}
            buttonStyle="borderless"
          />,
        ],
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
        ...(status != null ? { top: { spacing: 0, content: renderTopBar() } } : {}),
        bottom: { content: renderBottomBar() },
      }}
    >
      <GeometryReader>{({ size }) => renderCanvas(size)}</GeometryReader>
    </VStack>
  )
}

export default function App({ initialImage }: { initialImage?: UIImage | null }) {
  const dismiss = Navigation.useDismiss()
  return (
    <NavigationStack>
      <Screen onClose={dismiss} initialImage={initialImage} />
    </NavigationStack>
  )
}
