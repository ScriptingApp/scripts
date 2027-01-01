import { Button, HStack, Image, Spacer, Text, VStack } from "scripting"
import { zoomSource } from "../zoom"
import { entryKey } from "../catalog"
import { ScriptIcon } from "../ScriptIcon"
import { scriptCard, type BrowseProps } from "../Cards"
import type { RegistryEntry } from "../registry"
import { rowInfo } from "../rowInfo"
import { accent, full } from "../theme"

export function TopCard({
  entry: e,
  lang,
  onOpen,
  rank,
  namespace,
}: BrowseProps & { entry: RegistryEntry; rank: number }) {
  const info = rowInfo(e, lang, "weekly")
  const zoom = zoomSource(namespace, "rank/" + entryKey(e))
  return (
    <Button
      matchedTransitionSource={zoom}
      action={() => onOpen(e, zoom)}
      buttonStyle="plain"
      accessibilityLabel={"#" + rank + " · " + info.label}
    >
      <VStack alignment="leading" spacing={8} padding={12} frame={full} {...scriptCard(e)} contentShape="rect">
        <HStack spacing={8}>
          <ScriptIcon entry={e} size={36} />
          <VStack alignment="leading" spacing={3} frame={full}>
            <Text font={14} fontWeight="semibold" lineLimit={1} minScaleFactor={0.77}>
              {info.name}
            </Text>
            <Text font={12} foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.8}>
              {[info.author || info.trust, info.version].filter(Boolean).join(" · ")}
            </Text>
          </VStack>
        </HStack>
        <Text
          font={12}
          foregroundStyle="secondaryLabel"
          lineLimit={{ max: 2, reservesSpace: true }}
          multilineTextAlignment="leading"
        >
          {info.summary}
        </Text>
        <HStack spacing={5} font={12} foregroundStyle={accent}>
          <Text fontWeight="bold">{"#" + rank}</Text>
          <Spacer minLength={1} />
          {info.count ? (
            <>
              <Image systemName="arrow.down.to.line" />
              <Text lineLimit={1} fontWeight="medium">
                {info.count.text}
              </Text>
            </>
          ) : null}
        </HStack>
      </VStack>
    </Button>
  )
}
