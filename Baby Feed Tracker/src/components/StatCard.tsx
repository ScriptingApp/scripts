import { VStack, HStack, Text, RoundedRectangle } from "scripting"
import { C, R, f } from "../theme"

export function StatCard(props: {
  title: string
  value: string | number
  unit?: string
  caption?: string
  color?: string
}) {
  return (
    <VStack
      alignment="leading"
      spacing={5}
      padding={{ horizontal: 14, vertical: 12 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={{ style: C.card, shape: { type: "rect", cornerRadius: R.card } }}
      overlay={<RoundedRectangle cornerRadius={R.card} style="continuous" stroke={C.subtleLine} />}
    >
      <Text font={f(12)} foregroundStyle={C.mutedText} lineLimit={1} minScaleFactor={0.8}>{props.title}</Text>
      <HStack alignment="firstTextBaseline" spacing={4}>
        <Text font={f(24)} bold monospacedDigit foregroundStyle={(props.color ?? C.primaryText) as any}>{props.value}</Text>
        {props.unit ? <Text font={f(11)} foregroundStyle={C.faintText}>{props.unit}</Text> : null}
      </HStack>
      {props.caption ? <Text font={f(11)} foregroundStyle={C.faintText} lineLimit={1} minScaleFactor={0.8}>{props.caption}</Text> : null}
    </VStack>
  )
}
