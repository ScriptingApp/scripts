import { Script, Navigation, NavigationStack, VStack, HStack, Button, useState } from "scripting"
import FeedingRecordsView from "./FeedingRecordsView"
import { FeedingConfigView, type AddType } from "./FeedingConfigView"
import { DataHistoryView } from "./DataHistoryView"
import { presentFeedingShareSheet, shareFeedingStore } from "./store"
import { getI18n } from "./i18n"

const i18n = getI18n()

const allowedAddTypes: AddType[] = [
  "breast_milk",
  "formula",
  "solid_food",
  "water",
  "sleep",
  "urination",
  "bowel_movement",
  "medicine",
  "spit_up",
  "crying",
  "temperature",
  "vaccine",
  "milestone",
  "supplement",
  "length",
  "weight",
  "head",
]

function queryInitialType(): AddType | undefined {
  const value = Script.queryParameters?.type
  return allowedAddTypes.includes(value as AddType) ? value as AddType : undefined
}

export default function HomeView(props: { showsCloseButton?: boolean }) {
  const dismiss = Navigation.useDismiss()
  const initialType = queryInitialType()
  const [isAdding, setIsAdding] = useState(Boolean(initialType))
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  function handleSaved() {
    // 保存后直接关掉弹层；首页刷新后能看到新记录。
    setRefreshKey(refreshKey + 1)
  }

  async function handleShare() {
    try {
      await presentFeedingShareSheet()
    } catch (error) {
      console.error("打开共享面板失败，尝试生成共享链接", error)
      const info = await shareFeedingStore()
      if (info.url) {
        await ShareSheet.present([info.url])
      }
    }
  }

  return (
    <NavigationStack>
      <VStack
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        navigationTitle={i18n.app.name}
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: props.showsCloseButton === false ? undefined : <Button title={i18n.app.close} action={dismiss} />,
          primaryAction: (
            <HStack spacing={12}>
                <Button title={i18n.app.share} systemImage="person.2" action={handleShare} />
              <Button title={i18n.app.history} systemImage="clock" action={() => setIsHistoryOpen(true)} />
            </HStack>
          ),
        }}
        sheet={[
          {
            isPresented: isAdding,
            onChanged: setIsAdding,
            content: (
              <NavigationStack>
                <VStack
                  frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
                  navigationTitle={i18n.app.addRecord}
                  navigationBarTitleDisplayMode="inline"
                  toolbar={{
                    cancellationAction: <Button title={i18n.app.done} action={() => setIsAdding(false)} />,
                  }}
                >
                  <FeedingConfigView onSaved={handleSaved} onCancel={() => setIsAdding(false)} initialType={initialType} />
                </VStack>
              </NavigationStack>
            ),
          },
          {
            isPresented: isHistoryOpen,
            onChanged: setIsHistoryOpen,
            content: (
              <NavigationStack>
                <VStack
                  frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
                  navigationTitle={i18n.history.title}
                  navigationBarTitleDisplayMode="inline"
                  toolbar={{
                    cancellationAction: <Button title={i18n.app.done} action={() => setIsHistoryOpen(false)} />,
                  }}
                >
                  <DataHistoryView onChanged={() => setRefreshKey(refreshKey + 1)} />
                </VStack>
              </NavigationStack>
            ),
          },
        ]}
      >
        <FeedingRecordsView refreshKey={refreshKey} onAdd={() => setIsAdding(true)} onChanged={handleSaved} />
      </VStack>
    </NavigationStack>
  )
}
