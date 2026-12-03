import { Script, Navigation, NavigationStack, VStack, HStack, Button, useState, useEffect } from "scripting"
import FeedingRecordsView from "./FeedingRecordsView"
import { FeedingConfigView, type AddType } from "./FeedingConfigView"
import { DataHistoryView } from "./DataHistoryView"
import { loadStoreSummary, presentFeedingShareSheet, shareFeedingStore } from "./store"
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
  // 弹层里的表单不会被系统重建：每次打开换 key，保证时间与数据快照都是新的
  const [addSeq, setAddSeq] = useState(0)
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  // 默认显示邀请：只有确认当前账号不是 owner 时才隐藏，避免授权未就绪时把入口藏掉。
  const [canInvite, setCanInvite] = useState(true)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadStoreSummary()
      .then(info => { if (!cancelled && info) setCanInvite(info.isOwner) })
      .catch(() => { /* 查不到就保持显示 */ })
    return () => { cancelled = true }
  }, [])

  function handleSaved() {
    // 保存后直接关掉弹层；首页刷新后能看到新记录。
    setRefreshKey(key => key + 1)
  }

  async function handleShare() {
    try {
      await presentFeedingShareSheet()
      const info = await loadStoreSummary()
      if (info) setCanInvite(info.isOwner)
    } catch (error) {
      console.error("打开共享面板失败，尝试生成共享链接", error)
      try {
        const info = await shareFeedingStore()
        if (info.url) {
          await ShareSheet.present([info.url])
        } else {
          setToast(i18n.app.shareFailed)
        }
      } catch (fallbackError) {
        console.error("生成共享链接失败", fallbackError)
        setToast(i18n.app.shareFailed)
      }
    }
  }

  return (
    <NavigationStack>
      <VStack
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        navigationTitle={i18n.app.name}
        navigationBarTitleDisplayMode="inline"
        toast={{
          isPresented: toast != null,
          onChanged: value => { if (!value) setToast(null) },
          message: toast ?? "",
          position: "top",
          duration: 2,
        }}
        toolbar={{
          cancellationAction: props.showsCloseButton === false ? undefined : <Button title={i18n.app.close} action={dismiss} />,
          primaryAction: (
            <HStack spacing={12}>
              {canInvite ? (
                <Button title={i18n.app.share} systemImage="person.2" action={handleShare} />
              ) : null}
              <Button title={i18n.app.history} systemImage="clock" action={() => setIsHistoryOpen(true)} />
            </HStack>
          ),
        }}
        sheet={[
          {
            isPresented: isAdding,
            onChanged: setIsAdding,
            content: isAdding ? (
              <NavigationStack interactiveDismissDisabled>
                <VStack
                  frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
                  navigationTitle={i18n.app.addRecord}
                  navigationBarTitleDisplayMode="inline"
                >
                  <FeedingConfigView key={`add-${addSeq}`} onSaved={handleSaved} onCancel={() => setIsAdding(false)} initialType={initialType} />
                </VStack>
              </NavigationStack>
            ) : <VStack />,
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
                  <DataHistoryView onChanged={() => setRefreshKey(key => key + 1)} />
                </VStack>
              </NavigationStack>
            ),
          },
        ]}
      >
        <FeedingRecordsView refreshKey={refreshKey} onAdd={() => { setAddSeq(seq => seq + 1); setIsAdding(true) }} onChanged={handleSaved} />
      </VStack>
    </NavigationStack>
  )
}
