import { Button, VStack, ZStack, Text, Capsule } from "scripting"
import type { DayRecord } from "../types"
import { bowelCount, shortDate, urinationCount } from "../format"
import { brand, C, R, f } from "../theme"
import { getI18n } from "../i18n"

const i18n = getI18n()

const TRACK_HEIGHT = 56

export function DayBarButton(props: {
  day: DayRecord
  total: number
  maxTotal: number
  selected: boolean
  onTap: () => void
}) {
  const height = Math.max(8, Math.round((props.total / Math.max(props.maxTotal, 1)) * TRACK_HEIGHT))
  const bowel = bowelCount(props.day)
  const urine = urinationCount(props.day)
  const extras = [bowel > 0 ? `💩${bowel}` : "", urine > 0 ? `💧${urine}` : ""].filter(Boolean).join(" ")

  return (
    <Button action={props.onTap} buttonStyle="plain" accessibilityLabel={i18n.home.dayBarA11y(shortDate(props.day.date), props.total)}>
      <VStack
        spacing={5}
        padding={{ horizontal: 8, vertical: 7 }}
        background={props.selected ? { style: C.cardAlt, shape: { type: "rect", cornerRadius: R.chip } } : undefined}
      >
        <Text font={f(10)} foregroundStyle={props.selected ? C.primaryText : C.faintText}>{shortDate(props.day.date)}</Text>
        <ZStack alignment="bottom" frame={{ width: 18, height: TRACK_HEIGHT }}>
          <Capsule fill={C.segmented} frame={{ width: 8, height: TRACK_HEIGHT }} />
          <Capsule fill={(props.selected ? brand.accent : "#F9A8D4") as any} frame={{ width: 8, height }} />
        </ZStack>
        <Text font={f(10)} bold={props.selected} monospacedDigit foregroundStyle={(props.selected ? brand.accent : C.secondaryText) as any}>{props.total}</Text>
        <Text font={f(9)} foregroundStyle={C.faintText} lineLimit={1}>{extras.length > 0 ? extras : " "}</Text>
      </VStack>
    </Button>
  )
}
