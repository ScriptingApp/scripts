import { HStack, Spacer, Text, VStack, Widget } from "scripting"
import type { FeedingWidgetModel } from "./model"
import { LargeWidgetView } from "./LargeWidgetView"
import { MediumWidgetView } from "./MediumWidgetView"
import { SmallWidgetView } from "./SmallWidgetView"
import { f, W } from "./style"
import { getI18n } from "../i18n"

const i18n = getI18n()

/** 圆角锁屏/桌面配件用极简文案。 */
function AccessoryView(props: { model: FeedingWidgetModel }) {
  return (
    <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <HStack spacing={3}>
        <Text font={f(13)} bold foregroundStyle={W.text}>{props.model.totalMl} {i18n.units.ml}</Text>
        <Spacer />
        <Text font={f(10)} foregroundStyle={W.subtext}>🍼</Text>
      </HStack>
      <Text font={f(10)} foregroundStyle={W.subtext} lineLimit={1}>{props.model.latestAgoText}</Text>
    </VStack>
  )
}

/** 按 Widget.family 选布局：小 / 中 / 大各一套，避免固定两列在窄尺寸挤爆。 */
export function FeedingWidget(props: { model: FeedingWidgetModel }) {
  const family = Widget.family
  if (family === "systemSmall") return <SmallWidgetView model={props.model} />
  if (family === "systemMedium") return <MediumWidgetView model={props.model} />
  if (family === "systemLarge" || family === "systemExtraLarge" || family === "systemExtraLargePortrait") {
    return <LargeWidgetView model={props.model} />
  }
  if (family === "accessoryRectangular" || family === "accessoryInline" || family === "accessoryCircular") {
    return <AccessoryView model={props.model} />
  }
  return <SmallWidgetView model={props.model} />
}
