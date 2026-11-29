import { VStack, Text, RoundedRectangle } from "scripting"
import { C, R, f } from "../theme"

/** 统一卡片：圆角 + 细描边，替代深色模式下发灰的阴影。 */
export function SectionCard(props: {
  children: any
  title?: string
  subtitle?: string
  spacing?: number
  padding?: number
  radius?: number
}) {
  const radius = props.radius ?? R.card
  return (
    <VStack
      alignment="leading"
      spacing={props.spacing ?? 12}
      padding={props.padding ?? 16}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={{ style: C.card, shape: { type: "rect", cornerRadius: radius } }}
      overlay={<RoundedRectangle cornerRadius={radius} style="continuous" stroke={C.subtleLine} />}
    >
      {props.title ? (
        <VStack alignment="leading" spacing={3}>
          <Text font={f(17)} bold foregroundStyle={C.primaryText}>{props.title}</Text>
          {props.subtitle ? <Text font={f(12)} foregroundStyle={C.mutedText}>{props.subtitle}</Text> : null}
        </VStack>
      ) : null}
      {props.children}
    </VStack>
  )
}
