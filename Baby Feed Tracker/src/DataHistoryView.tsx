import {
  ScrollView,
  VStack,
  HStack,
  Text,
  TextField,
  DatePicker,
  Button,
  NavigationStack,
  Divider,
  Spacer,
  Image,
  useState,
  useEffect,
} from "scripting"
import type { FeedEvent, FeedType, FeedingData } from "./types"
import { emptyData, loadFeedingData, removeEventById, saveFeedingData } from "./store"
import { FeedingConfigView, type EditTarget } from "./FeedingConfigView"
import { C, f } from "./theme"
import { formatAmount, typeColor as feedTypeColor, timeMinutes, typeEmoji, typeLabel } from "./format"
import { getI18n } from "./i18n"

const i18n = getI18n()

type HistoryKind = "event" | "length" | "weight"

type HistoryItem = {
  id: string
  kind: HistoryKind
  date: string
  time?: string | null
  title: string
  subtitle: string
  dayIndex?: number
  eventIndex?: number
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
  const parts: string[] = []
  const amount = event.amount ?? event.amountMl
  if (amount != null) parts.push(formatAmount(amount, event.unit))
  if (event.durationMinutes != null) parts.push(i18n.units.minutes(event.durationMinutes))
  if (event.name) parts.push(event.name)
  if (event.note && event.note !== typeLabel(event.type)) parts.push(event.note)
  return parts.join(" · ") || "—"
}

/** 编辑时允许手输：先按当前语言标签匹配，再退化到类型 key。 */
function parseType(input: string, fallback: FeedType): FeedType {
  const text = input.trim().toLowerCase()
  if (!text) return fallback
  const entries = Object.entries(i18n.types) as Array<[FeedType, string]>
  const hit = entries.find(entry => entry[1].toLowerCase() === text || entry[0] === text)
  return hit ? hit[0] : fallback
}

function flattenData(data: FeedingData): HistoryItem[] {
  const rows: HistoryItem[] = []
  data.dailyRecords.forEach((day, dayIndex) => {
    day.events.forEach((event, eventIndex) => {
      rows.push({
        id: `event-${event.id ?? `${dayIndex}-${eventIndex}`}`,
        kind: "event",
        date: day.date,
        time: event.time,
        title: typeLabel(event.type),
        subtitle: eventSubtitle(event),
        dayIndex,
        eventIndex,
        eventId: event.id,
        type: event.type,
      })
    })
  })
  ;(data.baby.lengthMeasurements ?? []).forEach((item, measurementIndex) => {
    rows.push({
      id: `length-${measurementIndex}`,
      kind: "length",
      date: item.date,
      title: i18n.growth.length,
      subtitle: `${item.lengthCm} ${i18n.units.cm}${item.note ? ` · ${item.note}` : ""}`,
      measurementIndex,
    })
  })
  ;(data.baby.weightMeasurements ?? []).forEach((item, measurementIndex) => {
    rows.push({
      id: `weight-${measurementIndex}`,
      kind: "weight",
      date: item.date,
      title: i18n.growth.weight,
      subtitle: `${item.weightKg ?? ""} ${i18n.units.kg}${item.note ? ` · ${item.note}` : ""}`,
      measurementIndex,
    })
  })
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

function timeString(timestamp: number) {
  const date = new Date(timestamp)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function timestampFromParts(dateValue: string, timeValue?: string | null) {
  const [year, month, day] = dateValue.split("-").map(Number)
  const [hour, minute] = (timeValue || "00:00").split(":").map(Number)
  if (!year || !month || !day) return Date.now()
  return new Date(year, month - 1, day, hour || 0, minute || 0).getTime()
}

function numberOrUndefined(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return undefined
  const number = Number(trimmed)
  return Number.isFinite(number) ? number : undefined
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

function CircleIconButton(props: { title: string; systemImage: string; tint: string; role?: "destructive"; action: () => void }) {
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

function EditPanel(props: { item: HistoryItem; data: FeedingData; onSave: (data: FeedingData) => void | Promise<void>; onCancel: () => void }) {
  const item = props.item
  const event = item.kind === "event" ? props.data.dailyRecords[item.dayIndex!]?.events[item.eventIndex!] : undefined
  const length = item.kind === "length" ? props.data.baby.lengthMeasurements?.[item.measurementIndex!] : undefined
  const weight = item.kind === "weight" ? props.data.baby.weightMeasurements?.[item.measurementIndex!] : undefined

  const [timestamp, setTimestamp] = useState(timestampFromParts(item.date, event?.time))
  const [typeText, setTypeText] = useState(event ? typeLabel(event.type) : typeLabel("formula"))
  const [amountMl, setAmountMl] = useState(event?.amountMl != null ? String(event.amountMl) : "")
  const [durationMinutes, setDurationMinutes] = useState(event?.durationMinutes != null ? String(event.durationMinutes) : "")
  const [name, setName] = useState(event?.name ?? "")
  const [note, setNote] = useState(event?.note ?? length?.note ?? weight?.note ?? "")
  const [lengthCm, setLengthCm] = useState(length?.lengthCm != null ? String(length.lengthCm) : "")
  const [weightKg, setWeightKg] = useState(weight?.weightKg != null ? String(weight.weightKg) : "")

  async function saveEdit() {
    const next: FeedingData = JSON.parse(JSON.stringify(props.data))
    if (item.kind === "event") {
      const day = next.dailyRecords[item.dayIndex!]
      const target = day.events[item.eventIndex!]
      const newDate = dateString(timestamp)
      target.time = timeString(timestamp)
      target.type = parseType(typeText, target.type)
      delete (target as any).uncertain
      const amount = numberOrUndefined(amountMl)
      const duration = numberOrUndefined(durationMinutes)
      if (amount != null) target.amountMl = amount; else delete target.amountMl
      if (duration != null) target.durationMinutes = duration; else delete target.durationMinutes
      if (name.trim()) target.name = name.trim(); else delete target.name
      if (note.trim()) target.note = note.trim(); else delete target.note
      if (newDate !== day.date) {
        const moved = { ...target }
        day.events.splice(item.eventIndex!, 1)
        let newDay = next.dailyRecords.find(d => d.date === newDate)
        if (!newDay) {
          newDay = { date: newDate, babyAgeDays: 0, sourceImage: null, events: [] }
          next.dailyRecords.push(newDay)
        }
        newDay.events.push(moved)
      }
    } else if (item.kind === "length") {
      const target = next.baby.lengthMeasurements![item.measurementIndex!]
      target.date = dateString(timestamp)
      target.lengthCm = numberOrUndefined(lengthCm) ?? target.lengthCm
      if (note.trim()) target.note = note.trim(); else delete target.note
      next.baby.currentLengthCm = target.lengthCm
      next.baby.currentLengthMeasuredAt = target.date
    } else {
      const target = next.baby.weightMeasurements![item.measurementIndex!]
      target.date = dateString(timestamp)
      target.weightKg = numberOrUndefined(weightKg) ?? target.weightKg
      target.weightGrams = target.weightKg != null ? Math.round(target.weightKg * 1000) : target.weightGrams
      if (note.trim()) target.note = note.trim(); else delete target.note
      next.baby.currentWeightKg = target.weightKg ?? next.baby.currentWeightKg
      next.baby.currentWeightGrams = target.weightGrams ?? next.baby.currentWeightGrams
      next.baby.currentWeightMeasuredAt = target.date
    }
    await props.onSave(next)
  }

  return (
    <VStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      navigationTitle={i18n.history.editRecord}
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        cancellationAction: <Button title={i18n.common.cancel} action={props.onCancel} />,
        primaryAction: <Button title={i18n.common.save} systemImage="checkmark" action={saveEdit} />,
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
              title={item.kind === "event" ? i18n.add.dateTime : i18n.add.date}
              value={timestamp}
              onChanged={setTimestamp}
              displayedComponents={item.kind === "event" ? ["date", "hourAndMinute"] : ["date"]}
            />
            {item.kind === "event" ? <TextField title={i18n.history.type} value={typeText} onChanged={setTypeText} prompt={i18n.history.typePrompt} /> : null}
            {item.kind === "event" ? <TextField title={i18n.history.amountMl} value={amountMl} onChanged={setAmountMl} prompt={i18n.history.promptOptional} /> : null}
            {item.kind === "event" ? <TextField title={i18n.history.durationMinutes} value={durationMinutes} onChanged={setDurationMinutes} prompt={i18n.history.promptOptional} /> : null}
            {item.kind === "event" ? <TextField title={i18n.history.name} value={name} onChanged={setName} prompt={i18n.history.namePrompt} /> : null}
            {item.kind === "length" ? <TextField title={i18n.history.lengthCm} value={lengthCm} onChanged={setLengthCm} prompt={i18n.history.promptLength} /> : null}
            {item.kind === "weight" ? <TextField title={i18n.history.weightKg} value={weightKg} onChanged={setWeightKg} prompt={i18n.history.promptWeight} /> : null}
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
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingEvent, setEditingEvent] = useState<EditTarget | null>(null)
  const [isAdding, setIsAdding] = useState(false)
  const rows = flattenData(data)
  const editingItem = rows.find(row => row.id === editingId)

  useEffect(() => {
    let cancelled = false
    loadFeedingData().then(next => {
      if (cancelled) return
      setData(next)
      setIsLoaded(true)
    }).catch(error => {
      console.error("加载历史数据失败", error)
      if (!cancelled) setIsLoaded(true)
    })
    return () => { cancelled = true }
  }, [])

  async function persist(next: FeedingData) {
    setData(await saveFeedingData(next))
    setEditingId(null)
    if (props.onChanged) props.onChanged()
  }

  async function handleAdded() {
    setData(await loadFeedingData())
    setIsAdding(false)
    if (props.onChanged) props.onChanged()
  }

  async function deleteItem(item: HistoryItem) {
    if (item.kind === "event") {
      if (!item.eventId) return
      // 按 id 找天：行是快照，dayIndex 可能已经过期
      const day = data.dailyRecords.find(candidate => candidate.events.some(event => event.id === item.eventId))
      if (!day) return
      const filtered = removeEventById(data, day.date, item.eventId)
      if (filtered === data) return
      const cleaned = {
        ...filtered,
        dailyRecords: filtered.dailyRecords.filter(candidate => !(
          candidate.date === day.date && candidate.events.length === 0 && !candidate.note
        )),
      }
      await persist(cleaned)
      return
    }
    const next: FeedingData = JSON.parse(JSON.stringify(data))
    if (item.kind === "length") {
      next.baby.lengthMeasurements?.splice(item.measurementIndex!, 1)
      const latest = next.baby.lengthMeasurements?.[next.baby.lengthMeasurements.length - 1]
      if (latest) {
        next.baby.currentLengthCm = latest.lengthCm
        next.baby.currentLengthMeasuredAt = latest.date
      }
    } else {
      next.baby.weightMeasurements?.splice(item.measurementIndex!, 1)
      const latest = next.baby.weightMeasurements?.[next.baby.weightMeasurements.length - 1]
      if (latest) {
        next.baby.currentWeightKg = latest.weightKg ?? next.baby.currentWeightKg
        next.baby.currentWeightGrams = latest.weightGrams ?? Math.round(next.baby.currentWeightKg * 1000)
        next.baby.currentWeightMeasuredAt = latest.date
      }
    }
    await persist(next)
  }

  function openEditor(item: HistoryItem) {
    if (item.kind !== "event" || item.dayIndex == null || !item.eventId) {
      setEditingId(item.id)
      return
    }
    const day = data.dailyRecords[item.dayIndex]
    const event = day?.events.find(e => e.id === item.eventId)
    if (!day || !event || !event.id) return
    setEditingEvent({ date: day.date, id: event.id, event })
  }

  async function handleEventEdited() {
    setData(await loadFeedingData({ force: true }))
    if (props.onChanged) props.onChanged()
  }

  if (!isLoaded) {
    return (
      <ScrollView background={C.page} scrollContentBackground="hidden" navigationContainerBackground={C.page}>
        <VStack spacing={12} padding={24} background={C.page} frame={{ maxWidth: "infinity", minHeight: 520, alignment: "center" }}>
          <Image systemName="icloud.fill" font={f(28)} frame={{ width: 28, height: 28 }} renderingMode="template" foregroundStyle="#2563EB" />
          <Text font={f(17)} bold foregroundStyle={C.primaryText}>{i18n.app.syncingHistory}</Text>
        </VStack>
      </ScrollView>
    )
  }

  return (
    <ScrollView background={C.page} scrollContentBackground="hidden" navigationContainerBackground={C.page}>
      <VStack
        alignment="leading"
        spacing={14}
        padding={16}
        background={C.page}
        frame={{ maxWidth: "infinity", minHeight: 760, alignment: "topLeading" }}
        toolbar={{
          primaryAction: <Button title={i18n.common.add} systemImage="plus" action={() => setIsAdding(true)} />,
        }}
        sheet={[
          {
            isPresented: editingEvent != null,
            onChanged: presented => { if (!presented) setEditingEvent(null) },
            content: editingEvent ? (
              <NavigationStack>
                <VStack
                  frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
                  navigationTitle={i18n.edit.title}
                  navigationBarTitleDisplayMode="inline"
                  toolbar={{
                    cancellationAction: <Button title={i18n.common.cancel} action={() => setEditingEvent(null)} />,
                  }}
                >
                  <FeedingConfigView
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
              <NavigationStack>
                <EditPanel item={editingItem} data={data} onSave={persist} onCancel={() => setEditingId(null)} />
              </NavigationStack>
            ) : <VStack />,
          },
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
                    cancellationAction: <Button title={i18n.common.cancel} action={() => setIsAdding(false)} />,
                  }}
                            >
                  <FeedingConfigView onSaved={handleAdded} />
                </VStack>
              </NavigationStack>
            ),
          },
        ]}
      >
        <VStack alignment="leading" spacing={6}>
          <Text font={f(28)} bold foregroundStyle={C.primaryText}>{i18n.history.title}</Text>
          <Text font={f(13)} foregroundStyle={C.mutedText}>{i18n.history.subtitle(rows.length)}</Text>
        </VStack>
        {rows.map(item => (
          <Card key={item.id}>
            <HStack alignment="center" spacing={10}>
              <VStack spacing={2} frame={{ width: 62, alignment: "topLeading" }}>
                <Text font={f(13)} bold foregroundStyle={C.secondaryText}>{item.date.slice(5)}</Text>
                <Text font={f(11)} foregroundStyle={C.faintText}>{item.time ?? (item.kind === "length" ? i18n.growth.length : i18n.growth.weight)}</Text>
              </VStack>
              <VStack alignment="leading" spacing={5} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <Text font={f(16)} bold foregroundStyle={feedTypeColor(item.kind === "event" ? (item.type ?? "formula") : item.kind) as any}>{historyEmoji(item)} {item.title}</Text>
                <Text font={f(13)} foregroundStyle={C.mutedText}>{item.subtitle}</Text>
              </VStack>
              <HStack spacing={8}>
                <CircleIconButton title={i18n.common.edit} systemImage="pencil" tint="#2563EB" action={() => openEditor(item)} />
                <CircleIconButton title={i18n.common.delete} systemImage="trash" tint="#DC2626" role="destructive" action={() => deleteItem(item)} />
              </HStack>
            </HStack>
          </Card>
        ))}
      </VStack>
    </ScrollView>
  )
}
