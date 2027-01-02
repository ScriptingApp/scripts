import {
  Button,
  Circle,
  GlassEffectContainer,
  HStack,
  Image,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
  useState,
  useRef,
  useMemo,
  useObservable,
  type CommonViewProps,
  type VStackProps,
  type VirtualNode,
  type DynamicShapeStyle,
} from "scripting"
import { downloadMetric, entryKey, type Order } from "./catalog"
import { displayName, displaySummary, iconColor, type RegistryEntry } from "./registry"
import { t, formatSize, trustTone, type Lang } from "./i18n"
import { accent, full, glassSurface, palette, roundedShape, supportsLiquidGlass, warning, warm } from "./theme"
import { ScriptIcon, type IconProps } from "./ScriptIcon"
import { isMac } from "./platform"
import { zoomSource, type ZoomSource } from "./zoom"
import { rowInfo } from "./rowInfo"

export type BrowseProps = {
  lang: Lang
  onOpen: (entry: RegistryEntry, source?: ZoomSource) => void
  namespace?: NamespaceID
}
type CardProps = BrowseProps & { entry: RegistryEntry; scope?: string }
export function SectionTitle({
  title,
  action,
  label,
  subtitle,
  actionColor = accent,
  zoom,
}: {
  title: string
  subtitle?: string
  actionColor?: DynamicShapeStyle
  zoom?: ZoomSource
  action?: (source?: ZoomSource) => void
  label?: string
}) {
  return (
    <HStack spacing={8} frame={full}>
      <Text font="title3" fontWeight="bold">
        {title}
      </Text>
      {subtitle ? (
        <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.7}>
          {subtitle}
        </Text>
      ) : null}
      {action ? (
        <>
          <Spacer />
          <Button action={() => action(zoom)} matchedTransitionSource={zoom} buttonStyle="plain">
            <HStack spacing={5} foregroundStyle={actionColor} frame={{ minHeight: 34 }}>
              <Text font="subheadline" fontWeight="medium">
                {label || t("all")}
              </Text>
              <Image systemName="chevron.right" font="caption" />
            </HStack>
          </Button>
        </>
      ) : null}
    </HStack>
  )
}

export function TrustBadge({ entry }: { entry: RegistryEntry }) {
  const tone = trustTone(entry.trust || "unverified"),
    official = entry.trust === "official"
  return (
    <HStack
      spacing={4}
      foregroundStyle={official ? "systemBlue" : warning}
      padding={{ horizontal: 8, vertical: 4 }}
      background={{ style: official ? { light: "#E3F0FF", dark: "#102F4F" } : warm, shape: "capsule" }}
    >
      <Image systemName={tone.symbol} font={11} />
      <Text font="caption" lineLimit={1} minScaleFactor={0.72} fontWeight="semibold">
        {t(tone.labelKey)}
      </Text>
    </HStack>
  )
}

export function Orbit({ entry, size, trailing, onArtwork }: IconProps & { trailing?: number }) {
  const d = size * 1.18
  // Keep the rings concentric with the icon. Crop their trailing edge before compositing the glass.
  const outer = trailing == null ? 1.5 * size : Math.min(2.48 * size, isMac ? 224 : 244)
  const inner = size * (trailing == null ? 1.28 : 1.46)
  const diameters = [inner, (inner + outer) / 2, outer]
  const visibleWidth = trailing == null ? outer : Math.min(outer, (outer + d) / 2 + trailing)
  return (
    <ZStack frame={{ width: d, height: d }} allowsHitTesting={false} accessibilityHidden>
      <ZStack frame={{ width: outer, height: outer, alignment: "leading" }}>
        <ZStack clipped frame={{ width: visibleWidth, height: outer, alignment: "leading" }}>
          {diameters.map((diameter, i) => (
            <Circle
              key={i}
              stroke={{ shapeStyle: "rgba(255,255,255,0.16)", strokeStyle: { lineWidth: 0.85 } }}
              frame={{ width: diameter, height: diameter }}
            />
          ))}
        </ZStack>
      </ZStack>
      <ZStack
        frame={{ width: d, height: d }}
        background={{ style: "rgba(255,255,255,0.18)", shape: roundedShape(size * 0.32) }}
      >
        <ScriptIcon entry={entry} size={size} onArtwork={onArtwork} />
      </ZStack>
      <Image
        systemName="sparkle"
        font={16}
        foregroundStyle="white"
        offset={{ x: size * 0.5, y: -size * 0.72 }}
      />
      <Image
        systemName="sparkle"
        font={10}
        foregroundStyle="white"
        offset={{ x: -size * 0.61, y: size * 0.65 }}
      />
    </ZStack>
  )
}

const cardMaterial = supportsLiquidGlass ? UIGlass.clear().interactive(false) : undefined
function cardSurface(radius: number) {
  const shape = roundedShape(radius)
  return { shape, glassEffect: cardMaterial && { glass: cardMaterial, shape } }
}

const featuredSurface = cardSurface(26)
const rowSurface = cardSurface(17)

function withCardGlass(content: VirtualNode) {
  return cardMaterial ? <GlassEffectContainer spacing={0}>{content}</GlassEffectContainer> : content
}

function Featured({
  entry: e,
  lang,
  onOpen,
  namespace,
  width: w,
  height: h,
}: CardProps & { width: number; height: number }) {
  const name = displayName(e, lang),
    summary = displaySummary(e, lang)
  const colors = palette(iconColor(e))
  const { shape, glassEffect } = featuredSurface
  const zoom = zoomSource(namespace, "featured/" + entryKey(e))
  const padding = w < 300 ? 15 : 20,
    size = Math.round(Math.min(w * 0.29, 100))
  const author = [e.author?.name || t("communityFallback"), e.versionSource !== "fallback" && e.version]
    .filter(Boolean)
    .join("  ·  ")
  const count = downloadMetric(e, "downloads")?.toLocaleString()
  const peak = e.peakDownloadCount != null
  const downloadLabel = count == null ? undefined : t(peak ? "downloads" : "currentDownloads") + " " + count
  const value =
    count ??
    (formatSize(e.packageSize || e.package?.size) ||
      (e.repoStars != null ? "★ " + e.repoStars : t("openSource")))
  const content = (
    <VStack
      alignment="leading"
      spacing={0}
      foregroundStyle="white"
      padding={padding}
      frame={{ width: w, height: h, alignment: "leading" }}
      glassEffect={glassEffect}
      glassEffectTransition={zoom && glassEffect ? "identity" : undefined}
    >
      <HStack spacing={6}>
        <Image systemName="sparkles" font={15} />
        <Text font={13} fontWeight="semibold" lineLimit={1}>
          {t("featuredSection")}
        </Text>
        {e.trust === "official" ? (
          <Image systemName="checkmark.seal.fill" font={14} accessibilityLabel={t("officialTab")} />
        ) : null}
      </HStack>
      <HStack spacing={10} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <VStack alignment="leading" spacing={6} frame={full}>
          <Text font={w < 300 ? 21 : 25} fontWeight="bold" lineLimit={2} minScaleFactor={0.68}>
            {name}
          </Text>
          <Text font={13} fontWeight="medium" lineLimit={1} minScaleFactor={0.75}>
            {author}
          </Text>
          {summary ? (
            <Text font={14} fontWeight="medium" lineLimit={2} padding={{ top: 6 }}>
              {summary}
            </Text>
          ) : null}
        </VStack>
        <Orbit entry={e} size={size} trailing={padding} />
      </HStack>
      <HStack spacing={5} padding={{ top: 10 }}>
        <Image systemName={count != null ? "arrow.down.to.line" : "shippingbox"} font={14} />
        <Text font={16} fontWeight="bold" lineLimit={1} minScaleFactor={0.7}>
          {value}
        </Text>
        {count != null ? (
          <Text font={12} lineLimit={1} minScaleFactor={0.73}>
            {t(peak ? "featuredPeak" : "featuredCurrent")}
          </Text>
        ) : null}
        <Spacer minLength={2} />
        <HStack
          spacing={5}
          foregroundStyle={colors.dark}
          padding={{ horizontal: w < 300 ? 9 : 13, vertical: 8 }}
          background={{ style: "white", shape: "capsule" }}
        >
          <Text font={13} fontWeight="semibold" lineLimit={1} minScaleFactor={0.75}>
            {t("details")}
          </Text>
          <Image systemName="chevron.right" font={10} />
        </HStack>
      </HStack>
    </VStack>
  )
  // Match the entire painted label, including its gradient and glass container.
  // SwiftUI owns source visibility throughout interactive navigation.
  return (
    <Button
      action={() => onOpen(e, zoom)}
      buttonStyle="plain"
      accessibilityLabel={[name, author, t(trustTone(e.trust || "").labelKey), downloadLabel, summary]
        .filter(Boolean)
        .join(" · ")}
    >
      <ZStack
        frame={{ width: w, height: h }}
        background={{ style: colors.cover, shape }}
        clipShape={shape}
        contentShape={shape}
        matchedTransitionSource={zoom}
      >
        {withCardGlass(content)}
      </ZStack>
    </Button>
  )
}

export function Carousel({
  entries,
  width,
  lang,
  onOpen,
  namespace,
  inset = 20,
}: BrowseProps & { entries: RegistryEntry[]; width: number; inset?: number }) {
  const pair = width >= 590
  const gap = 14
  const cardWidth = Math.floor(pair ? (width - gap) / 2 : Math.max(210, width - (entries.length > 1 ? gap : 0)))
  const cardHeight = isMac ? 254 : 278
  const last = Math.max(0, entries.length - (pair ? 2 : 1))
  const [current, setCurrent] = useState(0)
  const index = Math.min(current, last)
  const position = useObservable<string | null>(entries.length ? entryKey(entries[0]) : null)
  const visible = useRef(0)
  const margin = isMac ? 0 : inset
  function select(value: number) {
    const next = Math.min(last, Math.max(0, value))
    if (visible.current === next) return
    visible.current = next
    setCurrent(next)
  }
  // Each native scroll target owns both the glass and the clipping boundary.
  // Keep these views stable while advancing the page indicator.
  const cards = useMemo(
    () =>
      entries.map((e) => (
        <ZStack
          key={entryKey(e)}
          frame={{ width: cardWidth, height: cardHeight }}
          clipShape={featuredSurface.shape}
          clipped
        >
          <Featured
            width={cardWidth}
            height={cardHeight}
            entry={e}
            lang={lang}
            onOpen={onOpen}
            namespace={namespace}
          />
        </ZStack>
      )),
    [entries, lang, onOpen, namespace, cardWidth, cardHeight],
  )
  function arrow(direction: number) {
    const next = index + direction
    return (
      <Button
        buttonStyle="plain"
        disabled={next < 0 || next > last}
        accessibilityLabel={t(direction < 0 ? "prev" : "next")}
        action={() => {
          if (entries[next]) {
            position.setValue(entryKey(entries[next]))
            select(next)
          }
        }}
      >
        <Image
          systemName={direction < 0 ? "chevron.left" : "chevron.right"}
          font={14}
          frame={{ width: 33, height: 33 }}
          {...glassSurface(17, true)}
        />
      </Button>
    )
  }
  if (!entries.length) return null
  return (
    <VStack spacing={10}>
      {isMac ? (
        <HStack>
          <Text font="title3" fontWeight="bold">
            {t("featuredSection")}
          </Text>
          <Spacer />
          {arrow(-1)}
          {arrow(1)}
        </HStack>
      ) : null}
      <ScrollView
        axes="horizontal"
        scrollIndicator="hidden"
        scrollTargetBehavior="viewAligned"
        scrollPosition={isMac ? { value: position, anchor: "leading" } : undefined}
        onScrollTargetVisibilityChange={{
          idType: "string",
          threshold: 0.6,
          onChanged: (ids) => {
            const first = entries.findIndex((e) => ids.some((id) => id === entryKey(e)))
            if (first >= 0 && (!pair || ids.length >= 2)) select(first)
          },
        }}
        onScrollPhaseChange={(_, phase, { geometry }) => {
          if (phase === "idle") {
            const x = geometry.contentOffset.x + geometry.contentInsets.leading
            select(Math.round(x / (cardWidth + gap)))
          }
        }}
        scrollEdgeEffectHidden={supportsLiquidGlass ? "horizontal" : undefined}
        scrollClipDisabled={false}
        frame={{ ...full, minHeight: cardHeight, maxHeight: cardHeight }}
        padding={margin ? { horizontal: -margin } : undefined}
        contentMargins={
          margin ? { edges: "horizontal", insets: margin, placement: "scrollContent" } : undefined
        }
      >
        <HStack spacing={gap} scrollTargetLayout>
          {cards}
        </HStack>
      </ScrollView>
      {!isMac && last > 0 ? (
        <HStack spacing={6} foregroundStyle="secondaryLabel">
          {entries.slice(0, last + 1).map((e, i) => (
            <VStack
              key={entryKey(e)}
              frame={{ width: i === index ? 17 : 5, height: 5 }}
              background={{ style: i === index ? accent : "tertiaryLabel", shape: "capsule" }}
            >
              <Spacer minLength={0} />
            </VStack>
          ))}
          <Spacer />
          <Text font="caption">{t("swipeMore")}</Text>
          <Image systemName="arrow.right" font={11} />
        </HStack>
      ) : null}
    </VStack>
  )
}

// Mac opens a sheet, so rows can still share one glass rendering pass.
export function CardList({ children }: { children: VirtualNode }) {
  return isMac ? withCardGlass(children) : children
}

export function tintedCard(color: string) {
  return {
    glassEffect: rowSurface.glassEffect,
    background: { style: palette(color).row, shape: rowSurface.shape },
  }
}

// Scripting also applies common modifier names to the component's outer view.
// Pass layout values under distinct names so only the inner stack gets them.
type RowButtonProps = Pick<VStackProps, "children" | "spacing"> & {
  color: string
  zoom?: ZoomSource
  action: () => void
  labelText: string
  contentPadding: CommonViewProps["padding"]
  gridHeight?: number
}

export function RowButton({
  color,
  zoom,
  action,
  labelText,
  spacing,
  contentPadding,
  gridHeight,
  children,
}: RowButtonProps) {
  const { glassEffect, background } = tintedCard(color)
  const content = (
    <VStack
      alignment="leading"
      spacing={spacing}
      padding={contentPadding}
      frame={gridHeight == null ? full : { ...full, minHeight: gridHeight, maxHeight: gridHeight }}
      glassEffect={glassEffect}
      glassEffectTransition={zoom && glassEffect ? "identity" : undefined}
      background={zoom ? undefined : background}
      contentShape={zoom ? undefined : "rect"}
    >
      {children}
    </VStack>
  )
  // Keep the gradient, glass and content inside the same measured Zoom source.
  return (
    <Button buttonStyle="plain" action={action} accessibilityLabel={labelText}>
      {zoom ? (
        <ZStack
          background={background}
          clipShape={rowSurface.shape}
          contentShape={rowSurface.shape}
          matchedTransitionSource={zoom}
        >
          {withCardGlass(content)}
        </ZStack>
      ) : (
        content
      )}
    </Button>
  )
}

export function ScriptRow({
  entry: e,
  lang,
  onOpen,
  namespace,
  scope = "results",
  order,
  rank,
  search,
  gridHeight,
}: CardProps & {
  order: Order
  rank?: number
  search?: boolean
  gridHeight?: number
}) {
  const info = rowInfo(e, lang, order)
  const grid = gridHeight != null
  const official = e.trust === "official"
  const small = grid ? 11 : isMac ? 12 : 13
  const title = grid ? 14 : isMac ? 15 : 17
  const zoom = zoomSource(namespace, scope + "/" + entryKey(e))
  const stats = info.count || info.stars || info.date
  return (
    <RowButton
      color={iconColor(e)}
      zoom={zoom}
      action={() => onOpen(e, zoom)}
      labelText={rank ? "#" + rank + " · " + info.label : info.label}
      spacing={grid ? 4 : 8}
      contentPadding={{ horizontal: grid ? 12 : 14, vertical: grid ? 8 : isMac ? 11 : 13 }}
      gridHeight={gridHeight}
    >
      <HStack spacing={grid ? 8 : 10} frame={full}>
        {rank != null ? (
          <Text font={title} fontWeight="bold" foregroundStyle={accent} lineLimit={1}>
            {String(rank)}
          </Text>
        ) : null}
        <ScriptIcon entry={e} size={grid ? 34 : isMac ? 39 : 44} />
        <VStack alignment="leading" spacing={grid ? 2 : 4} frame={full}>
          <HStack spacing={5}>
            <Text font={title} fontWeight="semibold" lineLimit={1} minScaleFactor={0.8}>
              {info.name}
            </Text>
            {official ? (
              <Image systemName="checkmark.seal.fill" font={small} foregroundStyle="systemBlue" />
            ) : null}
            <Spacer minLength={0} />
            {info.version ? (
              <Text
                font={small}
                fontWeight="medium"
                lineLimit={1}
                minScaleFactor={0.77}
                foregroundStyle={accent}
              >
                {info.version}
              </Text>
            ) : null}
          </HStack>
          <HStack spacing={5} font={small} foregroundStyle="secondaryLabel">
            {info.author ? (
              <Text lineLimit={1} minScaleFactor={0.8} foregroundStyle={search ? accent : "secondaryLabel"}>
                {info.author}
              </Text>
            ) : null}
            {!official || !info.author ? (
              <Text
                lineLimit={1}
                minScaleFactor={0.8}
                foregroundStyle={e.trust === "unverified" ? warning : accent}
              >
                {(info.author ? "· " : "") + info.trust}
              </Text>
            ) : null}
            <Spacer minLength={0} />
            {info.method ? (
              <Text
                lineLimit={1}
                minScaleFactor={0.78}
                layoutPriority={info.unavailable ? 1 : 0}
                foregroundStyle={info.unavailable ? warning : "secondaryLabel"}
              >
                {info.method}
              </Text>
            ) : null}
          </HStack>
        </VStack>
      </HStack>
      {info.summary ? (
        <Text
          font={grid ? 12 : isMac ? 13 : 14}
          foregroundStyle="secondaryLabel"
          frame={full}
          lineLimit={grid ? { max: 2, reservesSpace: true } : 2}
          multilineTextAlignment="leading"
        >
          {info.summary}
        </Text>
      ) : null}
      {stats ? (
        <HStack spacing={grid ? 8 : 10} font={small} foregroundStyle="secondaryLabel" frame={full}>
          {info.count ? (
            <HStack spacing={4} foregroundStyle={order === "stars" ? "secondaryLabel" : accent}>
              <Image systemName="arrow.down.to.line" font={small} />
              <Text fontWeight="medium" lineLimit={1} minScaleFactor={0.78}>
                {info.count.text}
              </Text>
            </HStack>
          ) : null}
          {info.stars ? (
            <HStack spacing={4} foregroundStyle={order === "stars" ? accent : "secondaryLabel"}>
              <Image systemName="star.fill" font={small - 1} />
              <Text lineLimit={1} minScaleFactor={0.8}>
                {info.stars}
              </Text>
            </HStack>
          ) : null}
          {info.date ? (
            <>
              <Spacer minLength={0} />
              <Text
                font={grid ? 11 : 12}
                lineLimit={1}
                minScaleFactor={0.78}
                foregroundStyle={order === "versionUpdates" || order === "newest" ? accent : "secondaryLabel"}
              >
                {info.date}
              </Text>
            </>
          ) : null}
        </HStack>
      ) : null}
    </RowButton>
  )
}
