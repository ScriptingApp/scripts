import { HStack, VStack, Text, Spacer, RoundedRectangle, Button, Image, ProgressView } from "scripting"
import type { FeedEvent } from "../types"
import { amountText, typeColor, typeEmoji, typeLabel } from "../format"
import { C, R, f } from "../theme"
import { getI18n } from "../i18n"

const i18n = getI18n()

/** 事件行：内容区可点开编辑，垃圾桶独立在右侧，两个命中区不重叠。 */
export function EventRow(props: { event: FeedEvent; onDelete?: () => void; onTap?: () => void; deleting?: boolean }) {
  const event = props.event
  // 大小便这类事件会把类型名写进 note，标题已经展示了，别再重复一行
  const noteText = event.note && event.note !== typeLabel(event.type) ? event.note : null

  const content = (
    <HStack alignment="top" spacing={10} frame={{ maxWidth: "infinity", alignment: "leading" }} contentShape="rect">
      <VStack alignment="center" spacing={1} frame={{ width: 44 }}>
        <Text font={f(13)} bold monospacedDigit foregroundStyle={C.secondaryText}>{event.time ?? "--:--"}</Text>
        <Text font={f(9)} foregroundStyle={C.faintText}>{i18n.common.recordLabel}</Text>
      </VStack>
      <RoundedRectangle cornerRadius={2} fill={typeColor(event.type) as any} frame={{ width: 3, height: 36 }} />
      <VStack alignment="leading" spacing={3} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <HStack spacing={8}>
          <Text font={f(15)} bold foregroundStyle={C.primaryText}>{typeEmoji(event.type)} {typeLabel(event.type)}</Text>
          <Spacer />
          <Text font={f(13)} monospacedDigit foregroundStyle={C.secondaryText}>{amountText(event)}</Text>
        </HStack>
        {noteText ? (
          <Text font={f(12)} foregroundStyle={C.mutedText} lineLimit={2} padding={{ horizontal: 8, vertical: 4 }}
            background={{ style: C.cardAlt, shape: { type: "rect", cornerRadius: R.chip } }}>
            {noteText}
          </Text>
        ) : null}
      </VStack>
    </HStack>
  )

  return (
    <HStack alignment="top" spacing={4} padding={{ vertical: 10 }}>
      {props.onTap ? (
        <Button action={props.onTap} buttonStyle="plain" frame={{ maxWidth: "infinity" }}>
          {content}
        </Button>
      ) : content}
      {props.deleting ? (
        <VStack alignment="center" frame={{ width: 24, height: 24 }} padding={4}>
          <ProgressView />
        </VStack>
      ) : props.onDelete ? (
        <Button action={props.onDelete} buttonStyle="plain" accessibilityLabel={i18n.common.deleteRecordA11y}>
          <Image systemName="trash" font={f(13)} foregroundStyle={C.faintText} padding={4} />
        </Button>
      ) : null}
    </HStack>
  )
}
