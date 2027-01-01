import { Circle, Device, Image, ProgressView, Text, VStack, ZStack, gradient, useState } from "scripting"
import { t } from "./i18n"
import { isMac } from "./platform"
import { accent, glassSurface, roundedShape } from "./theme"

const tile = gradient("linear", {
  colors: ["#799BFF", "#5856D6", "#6838CB"],
  startPoint: "topLeading",
  endPoint: "bottomTrailing",
})
const major = parseInt(Device.systemVersion, 10)
const canAnimate = major >= (isMac ? 14 : 17)

// Echo the featured cards' rings. The system animates the symbols without JS timers.
export function LibraryLoading() {
  const [playing, setPlaying] = useState(false)
  return (
    <VStack spacing={16}>
      <ZStack
        frame={{ width: 166, height: 166 }}
        accessibilityHidden
        allowsHitTesting={false}
        onAppear={() => setPlaying(true)}
      >
        {[134, 166].map((size) => (
          <Circle
            key={size}
            stroke={accent}
            opacity={size === 134 ? 0.22 : 0.12}
            frame={{ width: size, height: size }}
          />
        ))}
        <ZStack frame={{ width: 102, height: 102 }} {...glassSurface(29)}>
          <Image
            systemName="books.vertical.fill"
            font={46}
            foregroundStyle="white"
            frame={{ width: 86, height: 86 }}
            background={{ style: tile, shape: roundedShape(22) }}
            symbolEffect={
              canAnimate
                ? {
                    effect: "variableColorIterative",
                    value: playing,
                    options: { repeat: "continuous", speed: 0.85 },
                  }
                : undefined
            }
          />
        </ZStack>
        <Image
          systemName="sparkle"
          font={21}
          offset={{ x: 58, y: -59 }}
          foregroundStyle={accent}
          symbolEffect={
            canAnimate
              ? {
                  effect: "pulse",
                  value: playing,
                  options: { repeat: "continuous", speed: 0.7 },
                }
              : undefined
          }
        />
        <Image systemName="sparkle" font={12} offset={{ x: -57, y: 36 }} foregroundStyle={accent} />
      </ZStack>
      <Text font="subheadline" foregroundStyle="secondaryLabel" multilineTextAlignment="center">
        {t("loading")}
      </Text>
      {!canAnimate ? <ProgressView /> : null}
    </VStack>
  )
}
