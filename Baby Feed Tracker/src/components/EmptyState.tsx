import { VStack, Text, Image } from "scripting"
import { C, f } from "../theme"

export function EmptyState(props: { systemImage: string; title: string; caption?: string }) {
  return (
    <VStack spacing={8} padding={24} frame={{ maxWidth: "infinity" }}>
      <Image systemName={props.systemImage} font={f(30)} foregroundStyle={C.faintText} />
      <Text font={f(15)} bold foregroundStyle={C.secondaryText} multilineTextAlignment="center">{props.title}</Text>
      {props.caption ? (
        <Text font={f(12)} foregroundStyle={C.faintText} multilineTextAlignment="center">{props.caption}</Text>
      ) : null}
    </VStack>
  )
}
