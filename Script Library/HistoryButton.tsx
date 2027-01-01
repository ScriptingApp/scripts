import { Button, HStack, Image, Text, type CommonViewProps } from "scripting"
import { useDetailColors } from "./detailTheme"
import { glassSurface } from "./theme"

const buttonFrame = {
  minWidth: 0, maxWidth: "infinity",
  minHeight: 44, maxHeight: 44,
  alignment: "center",
} as const

type HistoryButtonProps = {
  title: string
  symbol: string
  action: () => void
  sheet?: CommonViewProps["sheet"]
}

export function HistoryButton({ title, symbol, action, sheet }: HistoryButtonProps) {
  const { accent } = useDetailColors()
  return (
    <Button
      action={action}
      sheet={sheet}
      accessibilityLabel={title}
      buttonStyle="plain"
      frame={buttonFrame}
      contentShape="capsule"
      {...glassSurface(22, true)}
    >
      <HStack
        spacing={5}
        padding={{ horizontal: 7 }}
        frame={buttonFrame}
        contentShape="capsule"
        foregroundStyle={accent}
      >
        <Image systemName={symbol} font="subheadline" />
        <Text font="subheadline" fontWeight="medium" lineLimit={1} minScaleFactor={0.75}>{title}</Text>
      </HStack>
    </Button>
  )
}
