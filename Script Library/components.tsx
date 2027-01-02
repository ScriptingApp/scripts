import {
  Button,
  Device,
  Divider,
  EmptyView,
  Group as MenuGroup,
  HStack,
  Image,
  Menu,
  NavigationStack,
  Picker,
  Script,
  ScrollView,
  Spacer,
  Text,
  VStack,
  type Color,
  useMemo,
  useRef,
  useState,
} from "scripting"
import {
  Access,
  DownloadFacts,
  Fact,
  Group,
  HistoryLinks,
  Recent,
  Source,
  Timeline,
  methodLabel,
  packageSize,
  source,
  version,
  type Links,
} from "./ActivityDetails"
import { visit } from "./actions"
import { entryKey } from "./catalog"
import { SectionTitle, TrustBadge, Orbit } from "./Cards"
import { ScriptIcon } from "./ScriptIcon"
import { DetailColors, useDetailColors, useIconTheme, type DetailTheme } from "./detailTheme"
import { PageBackground } from "./PageBackground"
import { t, formatDateTime, type Lang } from "./i18n"
import { capabilityInfo, permissionInfo, accessSummary } from "./labels"
import { displayName, displaySummary, type RegistryEntry } from "./registry"
import { repository } from "./releases"
import { useInstallLinks } from "./useInstallLinks"
import type { Library, LibraryState } from "./useLibrary"
import { RegistrySettings } from "./RegistrySettings"
import { zoomTransition, type ZoomSource } from "./zoom"
import { isMac } from "./platform"
import {
  accent,
  full,
  glassSurface,
  PAGE_BACKGROUND,
  panel,
  primaryButtonStyle,
  roundedShape,
  warning,
  warm,
} from "./theme"

type DetailContentProps = {
  entry: RegistryEntry
  lang: Lang
  asOf?: string
  wide?: boolean
}

type DetailProps = DetailContentProps & {
  onClose?: () => void
  zoom?: ZoomSource
  lifecycle?: { onAppear: () => void; onDisappear: () => void }
}
const sections = [
  { key: "overview", symbol: "doc.text" },
  { key: "statistics", symbol: "chart.bar.fill" },
  { key: "access", symbol: "hand.raised.fill" },
  { key: "source", symbol: "chevron.left.forwardslash.chevron.right" },
] as const
export function IconButton({ title, symbol, action }: { title: string; symbol: string; action: () => void }) {
  const d = isMac ? 34 : 40
  return (
    <Button buttonStyle="plain" action={action} accessibilityLabel={title}>
      <Image
        systemName={symbol}
        font={isMac ? 15 : 18}
        frame={{ width: d, height: d }}
        contentShape="circle"
        {...glassSurface(d / 2, true)}
      />
    </Button>
  )
}

function Install({ action, tint, hidden = false }: { action: () => void; tint: Color; hidden?: boolean }) {
  return (
    <Button
      action={action}
      opacity={hidden ? 0 : 1}
      allowsHitTesting={!hidden}
      accessibilityHidden={hidden}
      buttonStyle={primaryButtonStyle}
      buttonBorderShape="capsule"
      tint={tint}
      accessibilityLabel={t("installShort")}
    >
      <HStack spacing={5} padding={{ vertical: 4, horizontal: 2 }}>
        <Image systemName="arrow.down.to.line" font={14} />
        <Text font={14} fontWeight="semibold" lineLimit={1} minScaleFactor={0.8}>
          {t("installShort")}
        </Text>
      </HStack>
    </Button>
  )
}
function Approval({
  entry: e,
  lang,
  links,
  close,
  colors,
}: Pick<DetailContentProps, "entry" | "lang"> & { links: Links; close: () => void; colors: DetailTheme }) {
  const { accent } = colors
  const url = source(e)
  const permissions = e.permissions?.map((id) => permissionInfo(id, lang).label).join(", ")
  const change = accessSummary(e)
  return (
    <ScrollView
      presentationSizing={isMac ? "fitted" : undefined}
      frame={isMac ? { width: 455, height: 550 } : { maxWidth: "infinity" }}
      presentationDetents={[565, "large"]}
      presentationDragIndicator="visible"
      presentationBackground={colors.wash}
      tint={accent}
    >
      <VStack spacing={14} padding={20}>
        <ScriptIcon entry={e} size={66} />
        <Text font="title2" fontWeight="bold">
          {t("installConfirm")}
        </Text>
        <Text font="headline">{displayName(e, lang) + "  ·  " + version(e)}</Text>
        <Text font="subheadline" foregroundStyle="secondaryLabel" multilineTextAlignment="center">
          {t("unverifiedConfirm")}
        </Text>
        <Group>
          {url ? (
            <Button action={visit(url)} buttonStyle="plain">
              <HStack>
                <Text foregroundStyle="secondaryLabel" font="subheadline">
                  {t("repository")}
                </Text>
                <Spacer />
                <Text font="subheadline" multilineTextAlignment="trailing">
                  {repository(e) || url}
                </Text>
                <Image systemName="arrow.up.right" foregroundStyle={accent} />
              </HStack>
            </Button>
          ) : null}
          <Fact label={t("declared")} value={permissions || t("undeclared")} />
          <Fact
            label={t("installation")}
            value={[methodLabel(links), links.method === "release" && packageSize(e)]
              .filter(Boolean)
              .join(" · ")}
          />
          {links.method !== "checking" && links.resource ? (
            <Text textSelection font="caption" foregroundStyle="secondaryLabel">
              {links.resource}
            </Text>
          ) : null}
          {change ? (
            <Text font="footnote" foregroundStyle={warning}>
              {change}
            </Text>
          ) : null}
          {e.changes?.authorChanged ? <Text foregroundStyle={warning}>{t("authorChanged")}</Text> : null}
        </Group>
        <Button
          disabled={!links.scheme || links.method === "checking"}
          buttonStyle={primaryButtonStyle}
          buttonBorderShape="capsule"
          tint={colors.button}
          action={() => {
            close()
            void links.install(e)
          }}
        >
          <HStack spacing={6} frame={{ maxWidth: "infinity", minHeight: 32 }}>
            <Image systemName="arrow.down.to.line" />
            <Text fontWeight="semibold">{t("continueInstall")}</Text>
          </HStack>
        </Button>
        <Button buttonStyle="plain" foregroundStyle={accent} title={t("cancel")} action={close} />
      </VStack>
    </ScrollView>
  )
}
function Facts({ entry: e }: { entry: RegistryEntry }) {
  const fields: [string, string][] = [
    [t("version"), version(e)],
    [t("packageLabel"), packageSize(e) || "—"],
    [
      t(e.peakDownloadCount != null ? "featuredPeak" : "featuredCurrent"),
      (e.peakDownloadCount ?? e.downloadCount)?.toLocaleString() || "—",
    ],
    [
      t(e.updatedAtSource === "commit" ? "shortCommit" : "updated"),
      e.updatedAt ? formatDateTime(e.updatedAt).slice(5, 10).replace("-", "/") : "—",
    ],
  ]
  return (
    <HStack spacing={5} padding={{ vertical: 15, horizontal: 8 }} background={panel()}>
      {fields.map(([label, value], i) => (
        <VStack key={i} spacing={8} frame={{ minWidth: 0, maxWidth: "infinity" }}>
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.72}>
            {label}
          </Text>
          <Text font={16} fontWeight="semibold" lineLimit={1} minScaleFactor={0.64}>
            {value}
          </Text>
        </VStack>
      ))}
    </HStack>
  )
}

function MiniLink({
  symbol,
  label,
  value,
  action,
}: {
  symbol: string
  label: string
  value?: string
  action: () => void
}) {
  const { accent } = useDetailColors()
  return (
    <Button action={action} buttonStyle="plain">
      <HStack spacing={8} padding={{ horizontal: 14, vertical: 15 }} frame={full} contentShape="rect">
        <Image systemName={symbol} foregroundStyle={accent} />
        <Text font="subheadline" fontWeight="semibold" lineLimit={1} minScaleFactor={0.75}>
          {label}
        </Text>
        <Spacer minLength={3} />
        {value ? (
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.76}>
            {value}
          </Text>
        ) : null}
        <Image systemName="chevron.right" font="caption" foregroundStyle="secondaryLabel" />
      </HStack>
    </Button>
  )
}

function Overview({
  entry: e,
  lang,
  wide,
  asOf,
  change,
}: DetailContentProps & { change: (section: number) => void }) {
  const { accent } = useDetailColors()
  const summary = displaySummary(e, lang)
  const aliases = [
    ...(e.permissions || []).map((p) => permissionInfo(p, lang).label),
    ...(e.capabilities || []).map((c) => capabilityInfo(c, lang).label),
  ]
  const inspect = (
    <VStack spacing={0} background={panel()}>
      {!wide ? (
        <>
          <MiniLink
            symbol="hand.raised.fill"
            label={t("accessTitle")}
            value={aliases.join(" · ") || t("undeclared")}
            action={() => change(2)}
          />
          <Divider />
        </>
      ) : null}
      <MiniLink
        symbol="chevron.left.forwardslash.chevron.right"
        label={t("repository")}
        value={repository(e) || undefined}
        action={() => change(3)}
      />
      {wide ? (
        <>
          <Divider />
          <MiniLink
            symbol="shippingbox"
            label={t("installInfoSection")}
            value={e.releaseTag}
            action={() => change(3)}
          />
        </>
      ) : null}
    </VStack>
  )
  if (wide)
    return (
      <HStack alignment="top" spacing={18}>
        <VStack alignment="leading" spacing={20} frame={full}>
          <DownloadFacts entry={e} asOf={asOf} />
          <Recent entry={e} />
          <Button
            title={t("history")}
            systemImage="clock"
            buttonStyle="plain"
            foregroundStyle={accent}
            action={() => change(1)}
          />
        </VStack>
        <VStack alignment="leading" spacing={14} frame={full}>
          <Access entry={e} lang={lang} compact={() => change(2)} />
          <SectionTitle actionColor={accent} title={t("sourceTitle")} action={() => change(3)} />
          {inspect}
          {summary ? (
            <>
              <SectionTitle title={t("descriptionSection")} />
              <Text textSelection foregroundStyle="secondaryLabel">
                {summary}
              </Text>
            </>
          ) : null}
          <Facts entry={e} />
        </VStack>
      </HStack>
    )
  return (
    <VStack alignment="leading" spacing={15}>
      {summary ? (
        <>
          <SectionTitle title={t("descriptionSection")} />
          <Text textSelection font="body" foregroundStyle="secondaryLabel">
            {summary}
          </Text>
        </>
      ) : null}
      <HistoryLinks entry={e} />
      {e.accessChangedAt ? (
        <Button
          title={t("accessUpdates") + " · " + formatDateTime(e.accessChangedAt).slice(0, 10)}
          systemImage="exclamationmark.shield"
          buttonStyle="plain"
          foregroundStyle={warning}
          action={() => change(2)}
        />
      ) : null}
      <Recent entry={e} />
      {inspect}
    </VStack>
  )
}

// Preserve the same destination node when the native pop changes only isPresented.
export function useDetailContent(library: Library, wide = false) {
  const { detail, lang } = library
  const asOf = library.registry.generatedAt
  return useMemo(() => {
    if (isMac || !detail) return
    // iPad can cross the layout breakpoint while the detail is open.
    const sameLayout = wide === (detail.tab == null)
    return (
      <ScriptDetail
        key={entryKey(detail.entry)}
        entry={detail.entry}
        lang={lang}
        asOf={asOf}
        wide={wide}
        zoom={sameLayout ? detail.zoom : undefined}
        onClose={wide ? library.onCloseDetail : undefined}
        lifecycle={library.detailLifecycle}
      />
    )
  }, [detail, lang, asOf, wide])
}

export function ScriptDetail(props: DetailProps) {
  const { entry: e, lang, wide, onClose } = props
  const { colors, onArtwork } = useIconTheme(e)
  const { accent, selected } = colors
  const [section, change] = useState(0)
  const [review, setReview] = useState(false)
  const [compact, setCompact] = useState(false)
  const header = useRef({ visible: true, scrolling: false, offset: 0, compact: false, seen: false })
  function moveInstall(next: boolean) {
    if (header.current.compact === next) return
    header.current.compact = next
    void withAnimation(Animation.easeOut(0.2), () => setCompact(next))
  }
  function onHeaderVisibility(visible: boolean) {
    const state = header.current
    if (visible) state.seen = true
    state.visible = visible
    // A zoom can hide the header without moving the scroll view.
    if (props.zoom ? state.scrolling : state.seen) moveInstall(!visible)
  }
  const links = useInstallLinks(e)
  const name = displayName(e, lang),
    official = e.trust === "official",
    unavailable = e.status === "unavailable"
  const note = unavailable ? t("unavailable") : t(official ? "trustOfficialNote" : "thirdPartyHint")
  const trigger = () => {
    if (unavailable) return
    if (!links.scheme || official) void links.install()
    else setReview(true)
  }
  const url = source(e)
  const menu = (
    <Menu
      menuStyle={onClose ? "borderlessButton" : undefined}
      menuIndicator="hidden"
      label={
        <Image
          systemName="ellipsis"
          {...(onClose ? { frame: { width: 34, height: 34 }, ...glassSurface(17, true) } : {})}
          accessibilityLabel={t("moreInfo")}
        />
      }
    >
      {sections.map(({ key, symbol }, i) => (
        <Button
          key={key}
          title={t(key)}
          systemImage={section === i ? "checkmark" : symbol}
          action={() => change(i)}
        />
      ))}
      {url || links.resource || links.scheme ? <Divider /> : null}
      {url ? (
        <Button title={t("openSource")} systemImage="arrow.up.right" action={visit(url)} />
      ) : null}
      {links.resource ? (
        <Button title={t("copyInstallResource")} systemImage="doc.on.doc" action={links.copyResource} />
      ) : null}
      {links.scheme ? (
        <Button title={t("copyInstallScheme")} systemImage="link" action={links.copyScheme} />
      ) : null}
    </Menu>
  )
  const form = (
    <Picker title={t("inspect")} value={section} onChanged={change} pickerStyle="segmented" labelsHidden>
      {sections.map(({ key }, i) => (
        <Text key={key} tag={i}>
          {t(key)}
        </Text>
      ))}
    </Picker>
  )
  const sticky = compact && !unavailable ? <Install action={trigger} tint={colors.button} /> : menu
  return (
    <VStack
      spacing={0}
      frame={{ maxHeight: "infinity", maxWidth: "infinity" }}
      tint={accent}
      background={onClose ? <PageBackground wash={colors.wash} /> : undefined}
      {...props.lifecycle}
      navigationTransition={zoomTransition(props.zoom)}
      navigationBarVisibility={isMac ? undefined : onClose ? "hidden" : "visible"}
      navigationContainerBackground={onClose ? undefined : <PageBackground wash={colors.wash} />}
      navigationTitle={onClose ? undefined : compact ? name : t("inspect")}
      navigationBarTitleDisplayMode={isMac ? undefined : "inline"}
      toolbarBackgroundVisibility={isMac ? undefined : { visibility: "hidden", bars: ["navigationBar"] }}
      toolbar={!onClose ? { topBarTrailing: sticky } : undefined}
      sheet={{
        isPresented: review,
        onChanged: setReview,
        content: review ? (
          <Approval entry={e} lang={lang} colors={colors} links={links} close={() => setReview(false)} />
        ) : (
          <EmptyView />
        ),
      }}
    >
      {onClose ? (
        <HStack spacing={9} padding={{ vertical: 9, horizontal: 14 }}>
          <IconButton title={t("close")} symbol={isMac ? "xmark" : "chevron.left"} action={onClose} />
          <Spacer minLength={0} />
          {compact ? <ScriptIcon entry={e} size={30} /> : null}
          <Text font="headline" lineLimit={1}>
            {compact ? name : t("inspect")}
          </Text>
          <Spacer minLength={0} />
          {sticky}
        </HStack>
      ) : null}
      <ScrollView
        scrollContentBackground="hidden"
        frame={{ maxHeight: "infinity", maxWidth: "infinity" }}
        onScrollPhaseChange={
          props.zoom
            ? (_, phase, { geometry }) => {
                const state = header.current
                const wasScrolling = state.scrolling
                state.scrolling = phase !== "idle" && phase !== "tracking"
                if (phase !== "idle") return
                // A quick flick may cross the visibility threshold before the phase callback.
                const offset = Math.max(0, geometry.contentOffset.y + geometry.contentInsets.top)
                if (wasScrolling || offset !== state.offset) moveInstall(offset > 0 && !state.visible)
                state.offset = offset
              }
            : undefined
        }
      >
        <DetailColors.Provider value={colors}>
          <VStack
            spacing={17}
            alignment="leading"
            padding={{ horizontal: isMac ? 15 : 19, top: 14, bottom: 32 }}
            frame={full}
          >
            <HStack
              onScrollVisibilityChange={{ threshold: 0.45, onChanged: onHeaderVisibility }}
              spacing={wide ? 23 : 12}
              padding={wide ? 20 : 0}
              frame={full}
              background={wide ? { style: colors.cover, shape: roundedShape(22) } : undefined}
              clipShape={roundedShape(wide ? 22 : 0)}
            >
              {wide ? (
                <Orbit entry={e} size={108} onArtwork={onArtwork} />
              ) : (
                <ScriptIcon
                  onArtwork={onArtwork}
                  entry={e}
                  size={isMac ? 72 : (Device.sceneBounds?.width ?? Device.screen.width) < 370 ? 62 : 82}
                />
              )}
              <VStack alignment="leading" spacing={7} frame={full} foregroundStyle={wide ? "white" : "label"}>
                <Text font="title2" fontWeight="bold" lineLimit={2} minScaleFactor={0.69}>
                  {name}
                </Text>
                <HStack spacing={5}>
                  <Text font="subheadline" lineLimit={1} minScaleFactor={0.76}>
                    {e.author?.name || t("communityFallback")}
                  </Text>
                  <TrustBadge entry={e} />
                </HStack>
                <Text font="footnote" lineLimit={2} foregroundStyle={wide ? "white" : "secondaryLabel"}>
                  {unavailable
                    ? t("unavailable")
                    : [wide && version(e), methodLabel(links), wide && packageSize(e)]
                        .filter(Boolean)
                        .join("  ·  ")}
                </Text>
                {wide ? (
                  <>
                    <Text font="subheadline" lineLimit={2}>
                      {displaySummary(e, lang)}
                    </Text>
                    <HistoryLinks entry={e} />
                  </>
                ) : null}
              </VStack>
              {!unavailable ? <Install action={trigger} tint={colors.button} hidden={compact} /> : null}
            </HStack>
            {!wide ? <Facts entry={e} /> : null}
            <Button buttonStyle="plain" action={() => change(3)}>
              <HStack
                spacing={9}
                foregroundStyle={official && !unavailable ? accent : warning}
                padding={13}
                frame={full}
                background={{ style: official && !unavailable ? selected : warm, shape: roundedShape(15) }}
              >
                <Image
                  systemName={official && !unavailable ? "checkmark.seal.fill" : "exclamationmark.shield.fill"}
                />
                <Text font="footnote" fontWeight="medium" frame={full}>
                  {note}
                </Text>
                <Image systemName="chevron.right" font="caption" />
              </HStack>
            </Button>
            {form}
            {section === 0 ? (
              <Overview entry={e} lang={lang} wide={wide} asOf={props.asOf} change={change} />
            ) : section === 1 ? (
              <>
                <DownloadFacts entry={e} asOf={props.asOf} />
                <Timeline entry={e} />
              </>
            ) : section === 2 ? (
              <Access entry={e} lang={lang} />
            ) : (
              <Source entry={e} links={links} />
            )}
          </VStack>
        </DetailColors.Provider>
      </ScrollView>
    </VStack>
  )
}

export function SettingsSheet({ library: l }: { library: LibraryState }) {
  const options = [
    ["system", "langSystem"],
    ["zh", "langZh"],
    ["zh-Hant", "langZhHant"],
    ["en", "langEn"],
  ] as const
  const current = l.settings.language
  const language = t(options.find(([key]) => key === current)?.[1] ?? "langSystem")
  const languageItems = options.map(([key, label]) => (
    <Button
      key={key}
      title={t(label)}
      systemImage={current === key ? "checkmark" : undefined}
      action={() => l.onLanguageChange(key)}
    />
  ))
  const close = () => l.onSettingsChanged(false)
  const app = l.registry?.scripts.find((e) => e.trust === "official" && e.slug === "script-library") ?? {
    name: t("title"),
    slug: "script-library",
    icon: {
      symbol: Script.metadata?.icon || "books.vertical.fill",
      color: typeof Script.metadata?.color === "string" ? Script.metadata.color : undefined,
    },
  }
  return (
    <NavigationStack
      presentationSizing={isMac ? "fitted" : undefined}
      presentationDetents={["large"]}
      presentationBackground={PAGE_BACKGROUND}
    >
      <ScrollView
        navigationTitle={t("settingsTitle")}
        navigationBarTitleDisplayMode="inline"
        frame={isMac ? { width: 460, height: 560 } : { maxWidth: "infinity" }}
        toolbar={{ confirmationAction: <Button title={t("done")} action={close} /> }}
        background={PAGE_BACKGROUND}
      >
        <VStack spacing={18} padding={20}>
          <ScriptIcon entry={app} size={68} />
          <Text font="title2" fontWeight="bold">
            {t("title")}
          </Text>
          <Text foregroundStyle="secondaryLabel">{t("version") + " " + (Script.metadata?.version || "—")}</Text>
          <Menu
            menuStyle="borderlessButton"
            menuIndicator="hidden"
            accessibilityLabel={t("settingsLanguage") + " · " + language}
            contextMenu={{ menuItems: <MenuGroup>{languageItems}</MenuGroup> }}
            label={
              <HStack spacing={9} padding={14} frame={full} background={panel()} contentShape="rect">
                <Image systemName="globe" foregroundStyle={accent} />
                <Text foregroundStyle="label" fontWeight="medium">
                  {t("settingsLanguage")}
                </Text>
                <Spacer minLength={0} />
                <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.8}>
                  {language}
                </Text>
                <Image systemName="chevron.up.chevron.down" font="caption" foregroundStyle="secondaryLabel" />
              </HStack>
            }
          >
            {languageItems}
          </Menu>
          <RegistrySettings library={l} />
        </VStack>
      </ScrollView>
    </NavigationStack>
  )
}
