import { HStack, Spacer, Text, VStack, Widget } from "scripting"
import type { FeedingWidgetModel } from "./model"
import { HeaderLine, HeroAmount, MetricsGrid } from "./components"
import { f, W } from "./style"
import { getI18n } from "../i18n"

const i18n = getI18n()

export function MediumWidgetView(props: { model: FeedingWidgetModel }) {
  const model = props.model
  const padding = 10
  const gap = 12
  const metricsWidth = 150
  const leftWidth = Widget.displaySize.width - padding * 2 - gap - metricsWidth

  return (
    <VStack
      alignment="leading"
      spacing={8}
      padding={padding}
      frame={{ width: Widget.displaySize.width, height: Widget.displaySize.height, alignment: "topLeading" }}
    >
      <HeaderLine
        title={i18n.widget.today}
        subtitle={`${model.shortDate} · ${i18n.widget.ageDays(model.babyAgeDays)}`}
        status={model.latestSyncText}
      />

      <HStack alignment="top" spacing={gap} frame={{ width: Widget.displaySize.width - padding * 2 }}>
        <VStack alignment="leading" spacing={6} frame={{ width: leftWidth, alignment: "topLeading" }}>
          <HeroAmount value={model.totalMl} caption={model.latestAgoText} />
          <Text font={f(10)} foregroundStyle={W.subtext} lineLimit={1}>{model.latestText}</Text>
        </VStack>

        <VStack frame={{ width: metricsWidth }}>
          <MetricsGrid metrics={model.metrics.slice(0, 4)} width={metricsWidth} columns={2} compact />
        </VStack>
      </HStack>
    </VStack>
  )
}
