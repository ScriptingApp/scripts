import { HStack, VStack, Text, GlassEffectContainer, NamespaceReader } from "scripting"
import { brand, C, f } from "../theme"
import { supportsLiquidGlass } from "./GlassActionButton"

type Item = { id: string; title: string; tint?: string }

function tintOf(item: Item) {
  return (item.tint ?? brand.accent) as any
}

function TabLabel(props: { item: Item; selected: boolean; namespace?: NamespaceID }) {
  return (
    <Text
      font={f(13)}
      bold={props.selected}
      multilineTextAlignment="center"
      lineLimit={1}
      minScaleFactor={0.75}
      foregroundStyle={props.selected ? ("#FFFFFF" as any) : C.mutedText}
      padding={{ vertical: 12, horizontal: 12 }}
      frame={{ maxWidth: "infinity" }}
      glassEffect={
        props.selected
          ? { glass: UIGlass.regular().interactive(true).tint(tintOf(props.item)), shape: "capsule" }
          : { glass: UIGlass.identity(), shape: "capsule" }
      }
      glassEffectTransition="matchedGeometry"
      glassEffectID={props.namespace ? { id: props.item.id, namespace: props.namespace } : undefined}
    >
      {props.item.title}
    </Text>
  )
}

/** iOS 26：GlassEffectContainer + 交互式 UIGlass，选中块在 tab 间做 matchedGeometry 变形。 */
function GlassTabs(props: { items: Item[]; selected: string; onSelected: (id: string) => void }) {
  return (
    <GlassEffectContainer spacing={8}>
      <NamespaceReader>
        {(namespace: NamespaceID) => (
          <HStack
            spacing={4}
            padding={4}
            frame={{ maxWidth: "infinity" }}
            background={{ style: C.segmented, shape: "capsule" }}
          >
            {props.items.map(item => (
              <VStack
                key={item.id}
                spacing={0}
                frame={{ maxWidth: "infinity" }}
                contentShape="capsule"
                onTapGesture={() => props.onSelected(item.id)}
                accessibilityLabel={item.title}
              >
                <TabLabel item={item} selected={item.id === props.selected} namespace={namespace} />
              </VStack>
            ))}
          </HStack>
        )}
      </NamespaceReader>
    </GlassEffectContainer>
  )
}

/** iOS 26 以下：实心胶囊兜底。 */
function PlainTabs(props: { items: Item[]; selected: string; onSelected: (id: string) => void }) {
  return (
    <HStack spacing={4} padding={4} frame={{ maxWidth: "infinity" }} background={{ style: C.segmented, shape: "capsule" }}>
      {props.items.map(item => {
        const selected = item.id === props.selected
        return (
          <VStack
            key={item.id}
            spacing={0}
            frame={{ maxWidth: "infinity" }}
            contentShape="capsule"
            onTapGesture={() => props.onSelected(item.id)}
            background={selected ? { style: tintOf(item), shape: "capsule" } : undefined}
            accessibilityLabel={item.title}
          >
            <Text
              font={f(13)}
              bold={selected}
              multilineTextAlignment="center"
              lineLimit={1}
              minScaleFactor={0.75}
              foregroundStyle={selected ? ("#FFFFFF" as any) : C.mutedText}
              padding={{ vertical: 10, horizontal: 12 }}
              frame={{ maxWidth: "infinity" }}
            >
              {item.title}
            </Text>
          </VStack>
        )
      })}
    </HStack>
  )
}

/**
 * 轻量 tab / 分段控件：整块可点（contentShape + onTapGesture），
 * iOS 26 用 Liquid Glass，低版本退回实心胶囊。
 */
export function SegmentedControl(props: {
  items: Item[]
  selected: string
  onSelected: (id: string) => void
}) {
  if (!supportsLiquidGlass()) return <PlainTabs {...props} />
  return <GlassTabs {...props} />
}
