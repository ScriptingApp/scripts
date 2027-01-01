import { VStack } from "scripting"
import { ScriptDetail } from "../components"
import type { Lang } from "../i18n"
import type { RegistryEntry } from "../registry"

type DetailProps = { entry: RegistryEntry; lang: Lang; asOf?: string; onClose: () => void }

// Attach the same sheet to the current window for both Home and a standalone run.
export function MacDetailSheet(props: DetailProps) {
  return (
    <VStack
      presentationSizing="fitted"
      frame={{
        minWidth: 360,
        idealWidth: 600,
        maxWidth: 600,
        minHeight: 400,
        idealHeight: 780,
        maxHeight: 780,
      }}
    >
      <ScriptDetail {...props} />
    </VStack>
  )
}
