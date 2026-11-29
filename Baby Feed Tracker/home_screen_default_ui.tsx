import { NavigationStack, Text, VStack, useEffect, useState } from "scripting"
import HomeView from "./src/HomeView"
import { migrateLocalJsonToCloudAndDelete } from "./src/store"
import { C, f } from "./src/theme"
import { getI18n } from "./src/i18n"

const i18n = getI18n()

export default function HomeScreenDefaultUI() {
  const [isReady, setIsReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    migrateLocalJsonToCloudAndDelete()
      .catch(error => console.error("迁移本地喂养数据失败", error))
      .finally(() => {
        if (!cancelled) setIsReady(true)
      })
    return () => { cancelled = true }
  }, [])

  if (isReady) return <HomeView showsCloseButton={false} />

  return (
    <NavigationStack>
      <VStack
        spacing={10}
        frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "center" }}
        background={C.page}
        navigationTitle={i18n.app.name}
        navigationBarTitleDisplayMode="inline"
      >
        <Text font={f(17)} bold foregroundStyle={C.primaryText}>{i18n.app.preparing}</Text>
        <Text font={f(13)} foregroundStyle={C.mutedText}>{i18n.app.preparingHint}</Text>
      </VStack>
    </NavigationStack>
  )
}
