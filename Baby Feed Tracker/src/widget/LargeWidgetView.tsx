import { Divider, HStack, Spacer, Text, VStack, Widget } from "scripting"
import { EmptyTimeline, HeaderLine, QuickActions, TimelineRowInline } from "./components"
import type { FeedingWidgetModel } from "./model"
import { f, isTransparentWidget, palette, T } from "./style"
import { getI18n } from "../i18n"

const i18n = getI18n()

/**
 * 大尺寸：去掉「四张卡片」的平铺感，改成
 * 主数字 → 分割线 → 时间线 → 分割线 → 计数 → 快捷记录。
 */
export function LargeWidgetView(props: { model: FeedingWidgetModel }) {
  const model = props.model
  const p = palette()
  const transparent = isTransparentWidget()
  const accent = (transparent ? T.accent : "#2563EB") as any
  const deltaColor = (model.deltaUp == null
    ? p.subtext
    : model.deltaUp
      ? (transparent ? "#86EFAC" : "#16A34A")
      : (transparent ? "#FDBA74" : "#EA580C")) as any

  const padding = 14
  const innerWidth = Widget.displaySize.width - padding * 2

  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: padding, leading: padding, bottom: 16, trailing: padding }}
      frame={{ width: Widget.displaySize.width, height: Widget.displaySize.height, alignment: "topLeading" }}
      background={transparent ? { style: T.scrim, shape: { type: "rect", cornerRadius: 0 } } : undefined}
    >
      <HeaderLine
        title={i18n.widget.today}
        subtitle={`${model.shortDate} · ${i18n.home.ageDays(model.babyAgeDays)}`}
        status={model.latestSyncText}
      />

      <HStack alignment="bottom" spacing={8} frame={{ width: innerWidth }} padding={{ top: 10, bottom: 8 }}>
        <VStack alignment="leading" spacing={0}>
          <HStack alignment="firstTextBaseline" spacing={3}>
            <Text font={f(32)} bold foregroundStyle={accent}>{model.totalMl}</Text>
            <Text font={f(12)} bold foregroundStyle={accent}>{i18n.units.ml}</Text>
          </HStack>
          <Text font={f(10)} bold foregroundStyle={deltaColor} lineLimit={1}>{model.deltaText}</Text>
        </VStack>
        <Spacer />
        <VStack alignment="trailing" spacing={1}>
          <Text font={f(9)} foregroundStyle={p.subtext}>{i18n.widget.sinceLastFeed}</Text>
          <Text font={f(12)} bold foregroundStyle={p.text} lineLimit={1}>{model.latestAgoText}</Text>
        </VStack>
      </HStack>

      <Divider />

      <VStack alignment="leading" spacing={4} frame={{ width: innerWidth, alignment: "leading" }} padding={{ vertical: 8 }}>
        <HStack frame={{ width: innerWidth }}>
          <Text font={f(11)} bold foregroundStyle={p.text}>{i18n.widget.todayRecords}</Text>
          <Spacer />
          <Text font={f(9)} foregroundStyle={p.faint}>{i18n.widget.countShort(model.eventCount)}</Text>
        </HStack>
        {model.timeline.length === 0 ? <EmptyTimeline /> : (
          <VStack alignment="leading" spacing={4} frame={{ width: innerWidth, alignment: "leading" }}>
            {model.timeline.map(item => <TimelineRowInline key={item.id} item={item} />)}
          </VStack>
        )}
      </VStack>

      <Divider />

      <HStack spacing={10} frame={{ width: innerWidth }} padding={{ vertical: 8 }}>
        <Text font={f(10)} bold foregroundStyle={p.subtext}>💧 {model.urinationCount}</Text>
        <Text font={f(10)} bold foregroundStyle={p.subtext}>💩 {model.bowelCount}</Text>
        <Text font={f(10)} bold foregroundStyle={p.subtext}>😴 {model.sleepMinutes}{i18n.units.minuteShort}</Text>
        <Text font={f(10)} bold foregroundStyle={p.subtext}>🚰 {model.waterMl}{i18n.units.ml}</Text>
        <Spacer />
        <Text font={f(9)} foregroundStyle={p.faint} lineLimit={1}>
          {model.currentWeightText} · {model.currentLengthText}
        </Text>
      </HStack>

      <Spacer />

      <VStack alignment="leading" spacing={5} frame={{ width: innerWidth, alignment: "leading" }}>
        <Text font={f(11)} bold foregroundStyle={p.text}>{i18n.widget.quickAdd}</Text>
        <QuickActions width={innerWidth} />
      </VStack>
    </VStack>
  )
}
