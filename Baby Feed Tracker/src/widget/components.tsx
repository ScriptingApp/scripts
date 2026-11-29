import { Link, Divider, HStack, Spacer, Text, VStack, Script, RoundedRectangle } from "scripting"
import type { WidgetMetric, WidgetTimelineItem } from "./model"
import { f, isTransparentWidget, palette, radius, T } from "./style"
import { getI18n } from "../i18n"

const i18n = getI18n()

export function SectionCard(props: { children: any; spacing?: number; padding?: number; width?: number; minHeight?: number }) {
  const p = palette()
  return (
    <VStack
      alignment="leading"
      spacing={props.spacing ?? 5}
      padding={props.padding ?? 8}
      frame={{ width: props.width, minHeight: props.minHeight, alignment: "topLeading" }}
      background={{ style: p.panel, shape: { type: "rect", cornerRadius: radius.card } }}
      overlay={<RoundedRectangle cornerRadius={radius.card} style="continuous" stroke={p.line} />}
    >
      {props.children}
    </VStack>
  )
}

export function MetricChip(props: { metric: WidgetMetric; width?: number; compact?: boolean }) {
  const p = palette()
  const transparent = isTransparentWidget()
  const metric = props.metric
  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ horizontal: 6, vertical: 4 }}
      frame={{ width: props.width, minHeight: props.compact ? 30 : 36, alignment: "leading" }}
      background={{ style: transparent ? T.chip : metric.background, shape: { type: "rect", cornerRadius: radius.chip } }}
    >
      <Text font={f(9)} foregroundStyle={p.subtext} lineLimit={1} minScaleFactor={0.8}>{metric.emoji} {metric.label}</Text>
      <Text font={f(props.compact ? 12 : 14)} bold foregroundStyle={(transparent ? metric.darkColor : metric.color) as any} lineLimit={1}>{metric.value}</Text>
    </VStack>
  )
}

export function MetricsGrid(props: { metrics: WidgetMetric[]; width: number; columns?: number; compact?: boolean }) {
  const columns = props.columns ?? 2
  const spacing = 4
  const itemWidth = Math.floor((props.width - spacing * (columns - 1)) / columns)
  const rows: WidgetMetric[][] = []
  for (let index = 0; index < props.metrics.length; index += columns) {
    rows.push(props.metrics.slice(index, index + columns))
  }
  return (
    <VStack spacing={spacing} frame={{ width: props.width }}>
      {rows.map((row, rowIndex) => (
        <HStack key={`metric-row-${rowIndex}`} spacing={spacing} frame={{ width: props.width }}>
          {row.map(metric => <MetricChip key={metric.key} metric={metric} width={itemWidth} compact={props.compact} />)}
          {row.length < columns ? <VStack frame={{ width: itemWidth }} /> : null}
        </HStack>
      ))}
    </VStack>
  )
}

export function TimelineRow(props: { item: WidgetTimelineItem }) {
  const p = palette()
  const item = props.item
  return (
    <HStack spacing={6} frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <Text font={f(10)} bold foregroundStyle={p.faint} frame={{ width: 34, alignment: "leading" }}>{item.time}</Text>
      <Text font={f(13)}>{item.emoji}</Text>
      <VStack alignment="leading" spacing={0} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text font={f(11)} bold foregroundStyle={p.text} lineLimit={1}>{item.title}</Text>
        <Text font={f(10)} foregroundStyle={p.subtext} lineLimit={1}>{item.detail}</Text>
      </VStack>
    </HStack>
  )
}

export function EmptyTimeline(props: { title?: string; caption?: string }) {
  const p = palette()
  return (
    <VStack alignment="leading" spacing={2} padding={{ vertical: 2 }} frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <Text font={f(12)} bold foregroundStyle={p.text}>{props.title ?? i18n.widget.emptyTitle}</Text>
      <Text font={f(10)} foregroundStyle={p.subtext} lineLimit={2}>{props.caption ?? i18n.widget.emptyCaption}</Text>
    </VStack>
  )
}

function runURL(type?: string) {
  return type
    ? Script.createRunSingleURLScheme("宝宝喂养记录", { type })
    : Script.createRunSingleURLScheme("宝宝喂养记录")
}

function QuickTypeLink(props: { title: string; emoji: string; tint: string; background: any; type?: string; width: number }) {
  const transparent = isTransparentWidget()
  return (
    <Link url={runURL(props.type)} buttonStyle="plain">
      <HStack
        spacing={4}
        padding={{ horizontal: 6, vertical: 4 }}
        frame={{ width: props.width, minHeight: 24, alignment: "center" }}
        background={{ style: transparent ? T.chip : props.background, shape: { type: "rect", cornerRadius: radius.button } }}
      >
        <Text font={f(11)}>{props.emoji}</Text>
        <Text font={f(9)} bold foregroundStyle={(transparent ? "#FFFFFF" : props.tint) as any} lineLimit={1} minScaleFactor={0.75}>{props.title}</Text>
      </HStack>
    </Link>
  )
}

const quickItems = [
  { title: i18n.types.formula, emoji: "🥛", tint: "#B45309", background: { light: "#FEF3C7", dark: "#78350F" }, type: "formula" },
  { title: i18n.types.solid_food, emoji: "🥣", tint: "#C2410C", background: { light: "#FFEDD5", dark: "#7C2D12" }, type: "solid_food" },
  { title: i18n.types.urination, emoji: "💧", tint: "#0369A1", background: { light: "#E0F2FE", dark: "#0C4A6E" }, type: "urination" },
  { title: i18n.types.bowel_movement, emoji: "💩", tint: "#92400E", background: { light: "#FEF3C7", dark: "#451A03" }, type: "bowel_movement" },
  { title: i18n.types.sleep, emoji: "😴", tint: "#4338CA", background: { light: "#E0E7FF", dark: "#312E81" }, type: "sleep" },
]

export function QuickActions(props: { width: number }) {
  const spacing = 4
  const columns = 2
  const itemWidth = Math.floor((props.width - spacing) / columns)
  const rows: Array<typeof quickItems> = []
  for (let index = 0; index < quickItems.length; index += columns) {
    rows.push(quickItems.slice(index, index + columns))
  }
  return (
    <VStack spacing={spacing} frame={{ width: props.width }}>
      {rows.map((row, rowIndex) => (
        <HStack key={`quick-row-${rowIndex}`} spacing={spacing} frame={{ width: props.width }}>
          {row.map(item => (
            <QuickTypeLink
              key={item.title}
              title={item.title}
              emoji={item.emoji}
              tint={item.tint}
              background={item.background}
              type={item.type}
              width={row.length === 1 ? props.width : itemWidth}
            />
          ))}
        </HStack>
      ))}
    </VStack>
  )
}

export function HeaderLine(props: { title: string; subtitle: string; status: string }) {
  const p = palette()
  const transparent = isTransparentWidget()
  return (
    <HStack frame={{ maxWidth: "infinity", alignment: "center" }}>
      <VStack alignment="leading" spacing={0}>
        <Text font={f(16)} bold foregroundStyle={p.text} lineLimit={1} minScaleFactor={0.8}>{props.title}</Text>
        <Text font={f(10)} foregroundStyle={p.subtext} lineLimit={1} minScaleFactor={0.8}>{props.subtitle}</Text>
      </VStack>
      <Spacer />
      <Text
        font={f(9)}
        foregroundStyle={p.subtext}
        lineLimit={1}
        minScaleFactor={0.7}
        padding={{ horizontal: 6, vertical: 2 }}
        background={{ style: transparent ? T.chip : { light: "#FFF1F2", dark: "#1F2937" }, shape: { type: "rect", cornerRadius: 8 } }}
      >
        {props.status}
      </Text>
    </HStack>
  )
}

export function HeroAmount(props: { value: number; caption: string; accent?: string }) {
  const p = palette()
  const accent = (isTransparentWidget() ? T.accent : (props.accent ?? "#2563EB")) as any
  return (
    <VStack alignment="leading" spacing={0}>
      <HStack alignment="firstTextBaseline" spacing={3}>
        <Text font={f(28)} bold foregroundStyle={accent}>{props.value}</Text>
        <Text font={f(11)} bold foregroundStyle={accent}>{i18n.units.ml}</Text>
      </HStack>
      <Text font={f(10)} bold foregroundStyle={p.subtext} lineLimit={1}>{props.caption}</Text>
    </VStack>
  )
}

export function ThinDivider() {
  return <Divider />
}

/** 单行时间轴：时间 · 图标 · 名称 · 右侧数值。 */
export function TimelineRowInline(props: { item: WidgetTimelineItem }) {
  const p = palette()
  const item = props.item
  return (
    <HStack spacing={6} frame={{ maxWidth: "infinity", alignment: "center" }}>
      <Text font={f(10)} bold foregroundStyle={p.faint} frame={{ width: 34, alignment: "leading" }}>{item.time}</Text>
      <Text font={f(12)}>{item.emoji}</Text>
      <Text font={f(11)} bold foregroundStyle={p.text} lineLimit={1}>{item.title}</Text>
      <Spacer />
      <Text font={f(10)} foregroundStyle={p.subtext} lineLimit={1}>{item.detail}</Text>
    </HStack>
  )
}
