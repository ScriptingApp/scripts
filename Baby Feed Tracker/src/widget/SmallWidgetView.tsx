import { HStack, Spacer, Text, VStack, Widget } from "scripting"
import type { FeedingWidgetModel } from "./model"
import { HeroAmount } from "./components"
import { f, W } from "./style"
import { getI18n } from "../i18n"

const i18n = getI18n()

export function SmallWidgetView(props: { model: FeedingWidgetModel }) {
  const model = props.model
  return (
    <VStack
      alignment="leading"
      spacing={6}
      padding={12}
      frame={{ width: Widget.displaySize.width, height: Widget.displaySize.height, alignment: "topLeading" }}
    >
      <HStack frame={{ maxWidth: "infinity", alignment: "center" }}>
        <VStack alignment="leading" spacing={1}>
          <Text font={f(16)} bold foregroundStyle={W.text} lineLimit={1}>{i18n.widget.today}</Text>
          <Text font={f(10)} foregroundStyle={W.subtext} lineLimit={1}>{model.shortDate} · {i18n.widget.ageDays(model.babyAgeDays)}</Text>
        </VStack>
        <Spacer />
        <Text font={f(9)} foregroundStyle={W.faint} lineLimit={1} minScaleFactor={0.75}>{model.latestSyncText}</Text>
      </HStack>

      <HeroAmount value={model.totalMl} caption={model.latestAgoText} />

      <Spacer />

      <Text font={f(11)} bold foregroundStyle={W.text} lineLimit={1}>{model.latestText}</Text>
      <HStack spacing={8}>
        <Text font={f(10)} foregroundStyle={W.subtext} lineLimit={1}>🤱 {model.directMinutes}{i18n.units.minuteShort}</Text>
        <Text font={f(10)} foregroundStyle={W.subtext} lineLimit={1}>💧 {i18n.widget.countUnit(model.urinationCount)}</Text>
        <Text font={f(10)} foregroundStyle={W.subtext} lineLimit={1}>💩 {i18n.widget.countUnit(model.bowelCount)}</Text>
      </HStack>
    </VStack>
  )
}
