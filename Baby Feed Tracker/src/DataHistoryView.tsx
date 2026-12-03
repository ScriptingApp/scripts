import {
  ScrollView,
  VStack,
  HStack,
  Text,
  TextField,
  Label,
  DatePicker,
  Button,
  NavigationStack,
  Divider,
  Spacer,
  Image,
  ProgressView,
  useState,
  useRef,
  useEffect,
} from "scripting"
import type { BabyInfo, FeedEvent, FeedType, FeedingData } from "./types"
import { emptyData, isStaleDataError, loadFeedingData, removeEventRecord, updateBabyRecord } from "./store"
import { FeedingConfigView, type EditTarget } from "./FeedingConfigView"
import { C, f } from "./theme"
import { amountText, displayEventNote, typeColor as feedTypeColor, timeMinutes, typeEmoji, typeLabel } from "./format"
import { getI18n } from "./i18n"
import { changeGrowth, growthKinds, growthRows, growthValue, type GrowthKind, type GrowthRow } from "./growth"
import { SavingButtonLabel } from "./components/GlassActionButton"

const i18n = getI18n()

type HistoryKind = "event" | GrowthKind

type HistoryItem = {
  id: string
  kind: HistoryKind
  date: string
  time?: string | null
  title: string
  subtitle: string
  eventId?: string
  measurementIndex?: number
  /** 事件行直接带类型：不再用展示文案反查，否则切英文会全部变默认样式 */
  type?: FeedType
}

function historyEmoji(item: HistoryItem) {
  if (item.kind === "event") return typeEmoji(item.type ?? "formula")
  return typeEmoji(item.kind)
}

function eventSubtitle(event: FeedEvent) {
  const detail = amountText(event)
  const note = displayEventNote(event)
  return [detail === "—" || detail === typeLabel(event.type) ? undefined : detail, note].filter(Boolean).join(" · ") || "—"
}

/** 编辑时允许手输：先按当前语言标签匹配，再退化到类型 key。 */
function flattenData(data: FeedingData): HistoryItem[] {
  const rows: HistoryItem[] = []
  data.dailyRecords.forEach(day => {
    day.events.forEach((event, eventIndex) => {
      rows.push({
        id: `event-${day.date}-${event.id ?? eventIndex}`,
        kind: "event",
        date: day.date,
        time: event.time,
        title: typeLabel(event.type),
        subtitle: eventSubtitle(event),
        eventId: event.id,
        type: event.type,
      })
    })
  })
  for (const kind of growthKinds) {
    for (const item of growthRows(data.baby, kind)) {
      const amount = item.value == null ? i18n.common.notRecorded : `${item.value} ${unitForGrowth(kind)}`
      rows.push({
        id: `${kind}-${item.index}`,
        kind,
        date: item.date,
        title: i18n.growth[kind],
        subtitle: item.note ? `${amount} · ${item.note}` : amount,
        measurementIndex: item.index,
      })
    }
  }
  return rows.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date)
    return timeMinutes(b.time) - timeMinutes(a.time)
  })
}

function pad(n: number) {
  return n < 10 ? `0${n}` : `${n}`
}

function dateString(timestamp: number) {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function unitForGrowth(kind: GrowthKind) {
  return kind === "weight" ? i18n.units.kg : i18n.units.cm
}

/**
 * 在刚读到的生长列表里找回同一行：先按原下标核对日期，对不上再按「日期 + 数值」兜底。
 * 找不到就返回 undefined——宁可提示记录已变化，也不在错行上写。
 */
function growthIndexFor(baby: BabyInfo, kind: GrowthKind, row: GrowthRow): number | undefined {
  const rows = growthRows(baby, kind)
  const direct = rows[row.index]
  if (direct && direct.date === row.date) return row.index
  const fallback = rows.findIndex(item => item.date === row.date && item.value === row.value)
  return fallback >= 0 ? fallback : undefined
}

function timestampFromParts(dateValue: string, timeValue?: string | null) {
  const [year, month, day] = dateValue.split("-").map(Number)
  const [hour, minute] = (timeValue || "00:00").split(":").map(Number)
  if (!year || !month || !day) return Date.now()
  return new Date(year, month - 1, day, hour || 0, minute || 0).getTime()
}

function Card(props: { children: any; color?: string }) {
  return (
    <VStack
      alignment="leading"
      spacing={10}
      padding={14}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={{ style: C.card, shape: { type: "rect", cornerRadius: 20 } }}
    >
      {props.children}
    </VStack>
  )
}

function CircleIconButton(props: { title: string; systemImage: string; tint: string; role?: "destructive"; busy?: boolean; action: () => void }) {
  if (props.busy) {
    return (
      <VStack frame={{ width: 32, height: 32 }} alignment="center">
        <ProgressView />
      </VStack>
    )
  }
  return (
    <Button
      title={props.title}
      systemImage={props.systemImage}
      role={props.role as any}
      action={props.action}
      buttonStyle="borderedProminent"
      buttonBorderShape="circle"
      controlSize="small"
      tint={props.tint as any}
    />
  )
}

function EditPanel(props: {
  item: HistoryItem
  data: FeedingData
  onSave: (row: GrowthRow, patch: { date: string; value: number; note: string }) => Promise<"saved" | "invalid" | "failed">
  onCancel: () => void
}) {
  const item = props.item
  const kind = item.kind === "event" ? undefined : item.kind
  const row = kind == null ? undefined : growthRows(props.data.baby, kind).find(entry => entry.index === item.measurementIndex)
  const [timestamp, setTimestamp] = useState(timestampFromParts(item.date))
  const [note, setNote] = useState(row?.note ?? "")
  const [text, setText] = useState(row?.value != null ? String(row.value) : "")
  const [invalid, setInvalid] = useState(false)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [saveError, setSaveError] = useState(false)

  function cancelEdit() {
    if (!savingRef.current) props.onCancel()
  }

  async function saveEdit() {
    if (!kind || !row || savingRef.current) return
    const date = dateString(timestamp)
    const value = growthValue(text)
    if (value === row.value && date === row.date && note.trim() === (row.note ?? "").trim()) {
      props.onCancel()
      return
    }
    if (value == null) { setInvalid(true); return }
    setInvalid(false)
    savingRef.current = true
    setSaving(true)
    setSaveError(false)
    try {
      const outcome = await props.onSave(row, { date, value, note: note.trim() })
      if (outcome === "invalid") setInvalid(true)
      else if (outcome === "failed") setSaveError(true)
      // "saved" 由调用方关闭弹层
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <VStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      navigationTitle={i18n.history.editRecord}
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        cancellationAction: <Button title={i18n.common.cancel} action={cancelEdit} disabled={saving} />,
        primaryAction: (
          <Button action={saveEdit} disabled={saving}>
            {saving ? <SavingButtonLabel title={i18n.common.saving} /> : <Label title={i18n.common.save} systemImage="checkmark" />}
          </Button>
        ),
      }}
    >
      <ScrollView background={C.page} scrollContentBackground="hidden" navigationContainerBackground={C.page}>
        <VStack alignment="leading" spacing={16} padding={16} background={C.page} frame={{ maxWidth: "infinity", minHeight: 760, alignment: "topLeading" }}>
          <VStack alignment="leading" spacing={10} padding={16} background={{ style: C.header, shape: { type: "rect", cornerRadius: 24 } }}>
            <HStack>
              <VStack alignment="leading" spacing={5}>
                <Text font={f(24)} bold foregroundStyle={C.primaryText}>{i18n.history.editingBaby}</Text>
                <Text font={f(13)} foregroundStyle={C.secondaryText}>{i18n.history.editingHint}</Text>
              </VStack>
              <Spacer />
              <Image systemName="pencil.circle.fill" font={f(30)} frame={{ width: 30, height: 30 }} renderingMode="template" foregroundStyle="#2563EB" />
            </HStack>
          </VStack>

          <Card>
            <Text font={f(18)} bold foregroundStyle={C.primaryText}>{item.title}</Text>
            <Divider />
            <DatePicker
              title={i18n.add.date}
              value={timestamp}
              onChanged={setTimestamp}
              displayedComponents={["date"]}
            />
            {kind ? <TextField title={`${item.title} (${unitForGrowth(kind)})`} value={text} onChanged={value => { setText(value); setInvalid(false) }} /> : null}
            {invalid ? <Text foregroundStyle={C.primaryText}>{i18n.growth.invalidValue}</Text> : null}
            {saveError ? <Text foregroundStyle={C.primaryText}>{i18n.common.saveFailed}</Text> : null}
            <TextField title={i18n.history.note} value={note} onChanged={setNote} prompt={i18n.history.promptOptional} />
          </Card>
        </VStack>
      </ScrollView>
    </VStack>
  )
}

export function DataHistoryView(props: { onChanged?: () => void } = {}) {
  const [data, setData] = useState(emptyData())
  const [isLoaded, setIsLoaded] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [isSyncing, setIsSyncing] = useState(true)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingEvent, setEditingEvent] = useState<EditTarget | null>(null)
  const [isAdding, setIsAdding] = useState(false)
  // 弹层里的表单不会被系统重建：每次打开换 key，避免复用上一次的时间与数据快照
  const [addSeq, setAddSeq] = useState(0)
  const [editorSeq, setEditorSeq] = useState(0)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const rows = flattenData(data)
  const editingItem = rows.find(row => row.id === editingId)

  useEffect(() => {
    let cancelled = false
    loadFeedingData({ strict: true }).then(next => {
      if (cancelled) return
      setData(next)
      setIsLoaded(true)
    }).catch(error => {
      console.error("加载历史数据失败", error)
      if (!cancelled) setLoadFailed(true)
    }).finally(() => { if (!cancelled) setIsSyncing(false) })
    return () => { cancelled = true }
  }, [])

  async function reloadHistory(force: boolean) {
    setIsSyncing(true)
    try {
      setData(await loadFeedingData({ force, strict: true }))
      setIsLoaded(true)
      setLoadFailed(false)
    } catch (error) {
      console.error("加载历史数据失败", error)
      setLoadFailed(true)
    } finally {
      setIsSyncing(false)
    }
  }

  /**
   * 生长记录保存：写前重读云端，在刚读到的列表里按行打补丁，不用页面快照整包覆盖。
   * 返回 invalid = 读数无效；failed = 错误已提示（含行已被改过的情形）。
   */
  async function saveGrowthEdit(
    item: HistoryItem,
    row: GrowthRow,
    patch: { date: string; value: number; note: string },
  ): Promise<"saved" | "invalid" | "failed"> {
    if (item.kind === "event") return "failed"
    const kind = item.kind
    let located = false
    try {
      const saved = await updateBabyRecord(baby => {
        const index = growthIndexFor(baby, kind, row)
        if (index == null) return baby
        located = true
        return changeGrowth(baby, kind, index, patch)
      })
      if (!saved.applied) {
        if (located) return "invalid"
        // 这一行已被别处改过/删掉：不按旧下标写，先把页面刷到真相
        setToast(i18n.common.refreshNeeded)
        setEditingId(null)
        await reloadHistory(true)
        return "failed"
      }
      setData(saved.data)
      setEditingId(null)
      props.onChanged?.()
      return "saved"
    } catch (error) {
      console.error("保存生长记录失败", error)
      setToast(i18n.common.saveFailed)
      return "failed"
    }
  }

  async function handleAdded() {
    props.onChanged?.()
    await reloadHistory(false)
  }

  async function deleteItem(item: HistoryItem) {
    if (deletingId != null) return
    const confirmed = await Dialog.confirm({
      title: i18n.common.deleteTitle,
      message: i18n.common.deleteMessage,
      confirmLabel: i18n.common.delete,
      cancelLabel: i18n.common.cancel,
    })
    if (!confirmed) return
    setDeletingId(item.id)
    try {
      await performDelete(item)
    } catch (error) {
      console.error("删除记录失败", error)
      setToast(isStaleDataError(error) ? i18n.common.refreshNeeded : i18n.common.saveFailed)
    } finally {
      setDeletingId(null)
    }
  }

  async function performDelete(item: HistoryItem) {
    if (item.kind === "event") {
      if (!item.eventId) return
      // 写前重读云端：只删这一条，不再用页面快照整包覆盖
      const saved = await removeEventRecord(item.date, item.eventId)
      setData(saved.data)
      if (saved.applied) props.onChanged?.()
      return
    }
    const kind = item.kind as GrowthKind
    if (item.measurementIndex == null) return
    const row = growthRows(data.baby, kind).find(entry => entry.index === item.measurementIndex)
    if (!row) return
    const saved = await updateBabyRecord(baby => {
      const index = growthIndexFor(baby, kind, row)
      return index == null ? baby : changeGrowth(baby, kind, index, null)
    })
    setData(saved.data)
    if (!saved.applied) {
      setToast(i18n.common.refreshNeeded)
      await reloadHistory(true)
      return
    }
    props.onChanged?.()
  }

  function openEditor(item: HistoryItem) {
    setEditorSeq(seq => seq + 1)
    if (item.kind !== "event") {
      setEditingId(item.id)
      return
    }
    if (!item.eventId) return
    const day = data.dailyRecords.find(candidate => candidate.date === item.date && candidate.events.some(e => e.id === item.eventId))
    const event = day?.events.find(e => e.id === item.eventId)
    if (!day || !event || !event.id) return
    setEditingEvent({ date: day.date, id: event.id, event })
  }

  async function handleEventEdited() {
    props.onChanged?.()
    await reloadHistory(false)
  }

  if (!isLoaded) {
    return (
      <ScrollView background={C.page} scrollContentBackground="hidden" navigationContainerBackground={C.page}>
        <VStack spacing={12} padding={24} background={C.page} frame={{ maxWidth: "infinity", minHeight: 520, alignment: "center" }}>
          <Image systemName="icloud.fill" font={f(28)} frame={{ width: 28, height: 28 }} renderingMode="template" foregroundStyle="#2563EB" />
          <Text font={f(17)} bold foregroundStyle={C.primaryText}>{loadFailed && !isSyncing ? i18n.app.syncFailed : i18n.app.syncingHistory}</Text>
          {loadFailed && !isSyncing ? <Button title={i18n.common.retry} action={() => reloadHistory(true)} /> : null}
        </VStack>
      </ScrollView>
    )
  }

  return (
    <ScrollView
      background={C.page}
      scrollContentBackground="hidden"
      navigationContainerBackground={C.page}
      toast={{
        isPresented: toast != null,
        onChanged: value => { if (!value) setToast(null) },
        message: toast ?? "",
        position: "top",
        duration: 2,
      }}
    >
      <VStack
        alignment="leading"
        spacing={14}
        padding={16}
        background={C.page}
        frame={{ maxWidth: "infinity", minHeight: 760, alignment: "topLeading" }}
        toolbar={{
          primaryAction: <Button title={i18n.common.add} systemImage="plus" action={() => { setAddSeq(seq => seq + 1); setIsAdding(true) }} />,
        }}
        sheet={[
          {
            isPresented: editingEvent != null,
            onChanged: presented => { if (!presented) setEditingEvent(null) },
            content: editingEvent ? (
              <NavigationStack interactiveDismissDisabled>
                <VStack
                  frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
                  navigationTitle={i18n.edit.title}
                  navigationBarTitleDisplayMode="inline"
                >
                  <FeedingConfigView
                    key={`edit-${editingEvent.date}-${editingEvent.id}-${editorSeq}`}
                    editing={editingEvent}
                    onSaved={handleEventEdited}
                    onCancel={() => setEditingEvent(null)}
                  />
                </VStack>
              </NavigationStack>
            ) : <VStack />,
          },
          {
            isPresented: editingItem != null,
            onChanged: presented => { if (!presented) setEditingId(null) },
            content: editingItem ? (
              <NavigationStack interactiveDismissDisabled>
                <EditPanel
                  key={`growth-${editingItem.id}-${editorSeq}`}
                  item={editingItem}
                  data={data}
                  onSave={(row, patch) => saveGrowthEdit(editingItem, row, patch)}
                  onCancel={() => setEditingId(null)}
                />
              </NavigationStack>
            ) : <VStack />,
          },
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
                  <FeedingConfigView key={`add-${addSeq}`} onSaved={handleAdded} onCancel={() => setIsAdding(false)} />
                </VStack>
              </NavigationStack>
            ) : <VStack />,
          },
        ]}
      >
        <VStack alignment="leading" spacing={6}>
          <Text font={f(28)} bold foregroundStyle={C.primaryText}>{i18n.history.title}</Text>
          <Text font={f(13)} foregroundStyle={C.mutedText}>{i18n.history.subtitle(rows.length)}</Text>
        </VStack>
        {loadFailed ? <Card>
          <Text foregroundStyle={C.primaryText}>{i18n.app.showingCached}</Text>
          <Button title={i18n.common.retry} action={() => reloadHistory(true)} disabled={isSyncing} />
        </Card> : null}
        {rows.map(item => (
          <Card key={item.id}>
            <HStack alignment="center" spacing={10}>
              <VStack spacing={2} frame={{ width: 62, alignment: "topLeading" }}>
                <Text font={f(13)} bold foregroundStyle={C.secondaryText}>{item.date.slice(5)}</Text>
                <Text font={f(11)} foregroundStyle={C.faintText}>{item.kind === "event" ? item.time ?? "--:--" : i18n.growth[item.kind]}</Text>
              </VStack>
              <VStack alignment="leading" spacing={5} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <Text font={f(16)} bold foregroundStyle={feedTypeColor(item.kind === "event" ? (item.type ?? "formula") : item.kind) as any}>{historyEmoji(item)} {item.title}</Text>
                <Text font={f(13)} foregroundStyle={C.mutedText}>{item.subtitle}</Text>
              </VStack>
              {!loadFailed && !isSyncing ? <HStack spacing={8}>
                <CircleIconButton title={i18n.common.edit} systemImage="pencil" tint="#2563EB" action={() => openEditor(item)} />
                <CircleIconButton title={i18n.common.delete} systemImage="trash" tint="#DC2626" role="destructive" busy={deletingId === item.id} action={() => deleteItem(item)} />
              </HStack> : null}
            </HStack>
          </Card>
        ))}
      </VStack>
    </ScrollView>
  )
}
