import {
  ScrollView,
  VStack,
  HStack,
  ZStack,
  Grid,
  GridRow,
  Rectangle,
  Text,
  TextField,
  DatePicker,
  Slider,
  ProgressView,
  Button,
  Divider,
  Spacer,
  Image,
  useState,
  useEffect,
} from "scripting"
import type { FeedEvent, FeedType, FeedingData, TemperatureSite } from "./types"
import { emptyData, createEventId, loadFeedingData, moveEventById, replaceEventById, removeEventById, saveFeedingData, updateBabyMeasurements, upsertEvent } from "./store"
import { C, brand, f } from "./theme"
import { type AddDraft, readAddDraft, writeAddDraft } from "./addDraft"
import { BottomActionBar } from "./components/BottomActionBar"
import { GlassPrimaryButton } from "./components/GlassActionButton"
import { SegmentedControl } from "./components/SegmentedControl"
import { getI18n } from "./i18n"

const i18n = getI18n()

export type AddType =
  | "breast_milk"
  | "formula"
  | "solid_food"
  | "water"
  | "sleep"
  | "urination"
  | "bowel_movement"
  | "medicine"
  | "spit_up"
  | "crying"
  | "temperature"
  | "vaccine"
  | "milestone"
  | "supplement"
  | "length"
  | "weight"
  | "head"
  | "unknown_milk"
  | "unknown"

type BreastMilkUnit = "ml" | "minutes"

type TypeOption = {
  value: AddType
  label: string
  caption: string
  emoji: string
  color: string
  common?: boolean
}

const addTypeOptions: TypeOption[] = [
  { value: "breast_milk", label: i18n.types.breast_milk, caption: i18n.typeCaptions.breast_milk, emoji: "🍼", color: "#EC4899", common: true },
  { value: "formula", label: i18n.types.formula, caption: i18n.typeCaptions.formula, emoji: "🥛", color: "#F59E0B", common: true },
  { value: "solid_food", label: i18n.types.solid_food, caption: i18n.typeCaptions.solid_food, emoji: "🥣", color: "#F97316", common: true },
  { value: "water", label: i18n.types.water, caption: i18n.typeCaptions.water, emoji: "🚰", color: "#0EA5E9", common: true },
  { value: "sleep", label: i18n.types.sleep, caption: i18n.typeCaptions.sleep, emoji: "😴", color: "#6366F1", common: true },
  { value: "urination", label: i18n.types.urination, caption: i18n.typeCaptions.urination, emoji: "💧", color: "#0EA5E9", common: true },
  { value: "bowel_movement", label: i18n.types.bowel_movement, caption: i18n.typeCaptions.bowel_movement, emoji: "💩", color: "#92400E", common: true },
  { value: "medicine", label: i18n.types.medicine, caption: i18n.typeCaptions.medicine, emoji: "💉", color: "#DC2626", common: true },
  { value: "spit_up", label: i18n.types.spit_up, caption: i18n.typeCaptions.spit_up, emoji: "🤮", color: "#FB7185" },
  { value: "crying", label: i18n.types.crying, caption: i18n.typeCaptions.crying, emoji: "😭", color: "#EAB308" },
  { value: "temperature", label: i18n.types.temperature, caption: i18n.typeCaptions.temperature, emoji: "🌡️", color: "#EF4444" },
  { value: "vaccine", label: i18n.types.vaccine, caption: i18n.typeCaptions.vaccine, emoji: "🛡️", color: "#0EA5A4" },
  { value: "milestone", label: i18n.types.milestone, caption: i18n.typeCaptions.milestone, emoji: "🏁", color: "#14B8A6" },
  { value: "supplement", label: i18n.types.supplement, caption: i18n.typeCaptions.supplement, emoji: "💊", color: "#10B981" },
  { value: "length", label: i18n.growth.length, caption: i18n.typeCaptions.length, emoji: "📏", color: "#6366F1" },
  { value: "weight", label: i18n.growth.weight, caption: i18n.typeCaptions.weight, emoji: "⚖️", color: "#0F766E" },
  { value: "head", label: i18n.growth.head, caption: i18n.typeCaptions.head, emoji: "📐", color: "#7C3AED" },
  { value: "unknown_milk", label: i18n.types.unknown_milk, caption: i18n.typeCaptions.unknown_milk, emoji: "🍼", color: "#64748B" },
  { value: "unknown", label: i18n.types.unknown, caption: i18n.typeCaptions.unknown, emoji: "📝", color: "#64748B" },
]

const commonTypes = addTypeOptions.filter(option => option.common)
const moreTypes = addTypeOptions.filter(option => !option.common)

const solidFoodPresets = i18n.presets.solidFood
const medicinePresets: string[] = i18n.presets.medicine
const milestonePresets = i18n.presets.milestone
const spitLevels = i18n.presets.spitLevel
const temperatureSites: Array<{ id: TemperatureSite; title: string }> = [
  { id: "axillary", title: i18n.temperatureSites.axillary },
  { id: "ear", title: i18n.temperatureSites.ear },
  { id: "forehead", title: i18n.temperatureSites.forehead },
]

function timeString() {
  return new Date().toTimeString().slice(0, 5)
}

function numberOrUndefined(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return undefined
  const number = Number(trimmed)
  return Number.isFinite(number) ? number : undefined
}

function pad(n: number) {
  return n < 10 ? `0${n}` : `${n}`
}

function dateString(timestamp: number) {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function todayString() {
  return dateString(Date.now())
}

function timeStringFromTimestamp(timestamp: number) {
  const date = new Date(timestamp)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function timestampFromDateString(value: string) {
  const [year, month, day] = value.split("-").map(Number)
  if (!year || !month || !day) return Date.now()
  return new Date(year, month - 1, day, new Date().getHours(), new Date().getMinutes()).getTime()
}

function latestTimestamp(_data: FeedingData) {
  return timestampFromDateString(todayString())
}

function selectedOption(type: AddType) {
  return addTypeOptions.find(item => item.value === type) ?? addTypeOptions[0]
}

/** 事件 → 表单类型：亲喂在表单里是「母乳 + 分钟」。 */
export function addTypeOfEvent(event: FeedEvent): AddType {
  if (event.type === "direct_breastfeeding") return "breast_milk"
  return event.type as AddType
}

function unitOfEvent(event: FeedEvent): BreastMilkUnit {
  return event.type === "direct_breastfeeding" ? "minutes" : "ml"
}

function timestampOfEvent(date: string, time?: string | null) {
  const [year, month, day] = date.split("-").map(Number)
  const [hour, minute] = (time ?? timeString()).split(":").map(Number)
  if (!year || !month || !day) return Date.now()
  return new Date(year, month - 1, day, hour || 0, minute || 0).getTime()
}

/** 各类别默认数量：ml / g 都走同一个 amountValue。 */
function defaultAmountFor(type: AddType) {
  if (type === "solid_food") return 30
  if (type === "water") return 100
  return 120
}

function amountUnitLabel(type: AddType) {
  return type === "solid_food" ? "g" : "ml"
}

function Card(props: { children: any; spacing?: number }) {
  return (
    <VStack
      alignment="leading"
      spacing={props.spacing ?? 12}
      padding={14}
      background={{ style: C.card, shape: { type: "rect", cornerRadius: 22 } }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
    >
      {props.children}
    </VStack>
  )
}

function HeaderCard(props: { data: FeedingData; title: string; subtitle: string }) {
  const eventCount = props.data.dailyRecords.flatMap(day => day.events).length
  return (
    <VStack alignment="leading" spacing={10} padding={16} background={{ style: C.header, shape: { type: "rect", cornerRadius: 24 } }}>
      <HStack>
        <VStack alignment="leading" spacing={5}>
          <Text font={f(24)} bold foregroundStyle={C.primaryText}>{props.title}</Text>
          <Text font={f(13)} foregroundStyle={C.secondaryText}>{props.subtitle}</Text>
        </VStack>
        <Spacer />
        <Image systemName="figure.and.child.holdinghands" font={f(30)} frame={{ width: 30, height: 30 }} renderingMode="template" foregroundStyle="#2563EB" />
      </HStack>
      <HStack spacing={8}>
        <Text font={f(12)} foregroundStyle="#1D4ED8" padding={{ horizontal: 10, vertical: 5 }} background={{ style: "#EFF6FF", shape: { type: "capsule", style: "continuous" } }}>{i18n.units.days(props.data.dailyRecords.length)}</Text>
        <Text font={f(12)} foregroundStyle="#1D4ED8" padding={{ horizontal: 10, vertical: 5 }} background={{ style: "#EFF6FF", shape: { type: "capsule", style: "continuous" } }}>{i18n.units.records(eventCount)}</Text>
      </HStack>
    </VStack>
  )
}

function TypeChip(props: { option: TypeOption; selected: boolean; onTap: () => void }) {
  return (
    <Button action={props.onTap} buttonStyle="plain" frame={{ maxWidth: "infinity" }}>
      <HStack
        alignment="center"
        spacing={8}
        padding={{ horizontal: 10, vertical: 8 }}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
        background={{ style: (props.selected ? props.option.color : C.cardAlt) as any, shape: { type: "rect", cornerRadius: 16 } }}
      >
        <Text font={f(20)}>{props.option.emoji}</Text>
        <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <Text font={f(14)} bold foregroundStyle={props.selected ? C.selectedText : C.primaryText}>{props.option.label}</Text>
          <Text font={f(10)} foregroundStyle={props.selected ? C.selectedText : C.faintText}>{props.option.caption}</Text>
        </VStack>
      </HStack>
    </Button>
  )
}

function TypeGrid(props: { options: TypeOption[]; selectedType: AddType; setType: (type: AddType) => void }) {
  const rows: TypeOption[][] = []
  for (let index = 0; index < props.options.length; index += 2) {
    rows.push(props.options.slice(index, index + 2))
  }
  return (
    <Grid horizontalSpacing={8} verticalSpacing={8} frame={{ maxWidth: "infinity" }}>
      {rows.map((row, rowIndex) => (
        <GridRow key={`type-row-${rowIndex}`}>
          {row.map(option => (
            <VStack key={option.value} gridCellColumns={row.length === 1 ? 2 : undefined} frame={{ maxWidth: "infinity" }}>
              <TypeChip option={option} selected={props.selectedType === option.value} onTap={() => props.setType(option.value)} />
            </VStack>
          ))}
        </GridRow>
      ))}
    </Grid>
  )
}

function OptionPill(props: { title: string; selected: boolean; action: () => void; color?: string }) {
  return (
    <Button action={props.action} buttonStyle="plain">
      <Text
        font={f(13)}
        bold={props.selected}
        foregroundStyle={props.selected ? C.selectedText : C.secondaryText}
        lineLimit={1}
        padding={{ horizontal: 12, vertical: 8 }}
        background={{ style: (props.selected ? (props.color ?? C.selectedPill) : C.cardAlt) as any, shape: { type: "rect", cornerRadius: 12 } }}
      >
        {props.title}
      </Text>
    </Button>
  )
}

function QuickOptions(props: { values: number[]; value: number; unit: string; onChanged: (value: number) => void; color?: string }) {
  return (
    <HStack spacing={8} frame={{ maxWidth: "infinity", alignment: "leading" }}>
      {props.values.map(value => (
        <OptionPill key={`${value}`} title={`${value}${props.unit}`} selected={Math.round(props.value) === value} color={props.color} action={() => props.onChanged(value)} />
      ))}
    </HStack>
  )
}

function SliderField(props: {
  title: string
  value: number
  unit: string
  min: number
  max: number
  step: number
  onChanged: (value: number) => void
  quickValues?: number[]
  color?: string
  caption?: string
  precision?: number
}) {
  const factor = props.precision != null ? Math.pow(10, props.precision) : 1
  const rounded = Math.round((Math.round(props.value / props.step) * props.step) * factor) / factor
  return (
    <VStack alignment="leading" spacing={10} frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <HStack>
        <Text font={f(15)} bold foregroundStyle={C.primaryText}>{props.title}</Text>
        <Spacer />
        <Text
          font={f(17)}
          bold
          foregroundStyle={(props.color ?? "#2563EB") as any}
          padding={{ horizontal: 10, vertical: 5 }}
          background={{ style: C.cardAlt, shape: { type: "rect", cornerRadius: 12 } }}
        >
          {rounded}{props.unit}
        </Text>
      </HStack>
      {props.caption ? <Text font={f(12)} foregroundStyle={C.mutedText}>{props.caption}</Text> : null}
      <Slider
        value={props.value}
        onChanged={props.onChanged}
        min={props.min}
        max={props.max}
        step={props.step}
        label={<Text>{props.title}</Text>}
        minValueLabel={<Text font={f(11)}>{props.min}</Text>}
        maxValueLabel={<Text font={f(11)}>{props.max}</Text>}
      />
      {props.quickValues ? <QuickOptions values={props.quickValues} value={rounded} unit={props.unit} onChanged={props.onChanged} color={props.color} /> : null}
    </VStack>
  )
}

function PassiveHint(props: { title: string; value: string; color?: string }) {
  return (
    <HStack spacing={8} padding={12} frame={{ maxWidth: "infinity", alignment: "leading" }} background={{ style: C.cardAlt, shape: { type: "rect", cornerRadius: 14 } }}>
      <Text font={f(15)}>{props.title}</Text>
      <Text font={f(14)} bold foregroundStyle={(props.color ?? C.secondaryText) as any}>{props.value}</Text>
      <Spacer />
    </HStack>
  )
}

function LabeledTextField(props: { label: string; value: string; prompt: string; onChanged: (value: string) => void }) {
  return (
    <VStack alignment="leading" spacing={6} frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <Text font={f(12)} foregroundStyle={C.mutedText}>{props.label}</Text>
      <TextField
        title=""
        value={props.value}
        onChanged={props.onChanged}
        prompt={props.prompt}
        textInputBorderShape="roundedRectangle"
      />
    </VStack>
  )
}

function PresetChips(props: { title: string; values: string[]; value: string; onSelected: (value: string) => void; color?: string }) {
  return (
    <VStack alignment="leading" spacing={8} frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <Text font={f(12)} foregroundStyle={C.mutedText}>{props.title}</Text>
      <HStack spacing={8} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        {props.values.map(value => (
          <OptionPill key={value} title={value} selected={props.value === value} color={props.color} action={() => props.onSelected(value)} />
        ))}
      </HStack>
    </VStack>
  )
}

export type EditTarget = {
  date: string
  id: string
  event: FeedEvent
}

export function FeedingConfigView(props: {
  onSaved?: (date?: string) => void
  initialType?: AddType
  editing?: EditTarget
  onCancel?: () => void
} = {}) {
  const { onSaved, onCancel, editing } = props
  const editEvent = editing?.event
  const [data, setData] = useState(emptyData())
  const [isLoaded, setIsLoaded] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  // 带入上次的设置：类型、单位、奶量、亲喂时长、补充剂名。编辑模式优先用记录本身的值。
  const [draft, setDraft] = useState<AddDraft>(() => readAddDraft())
  const rememberedType: AddType = addTypeOptions.some(option => option.value === draft.addType)
    ? draft.addType as AddType
    : "breast_milk"
  const initialType: AddType = editEvent ? addTypeOfEvent(editEvent) : (props.initialType ?? rememberedType)
  const initialUnit: BreastMilkUnit = editEvent ? unitOfEvent(editEvent) : draft.breastMilkUnit
  const initialAmount = editEvent
    ? (editEvent.amount ?? editEvent.amountMl ?? defaultAmountFor(initialType))
    : (draft.amounts[initialType] ?? defaultAmountFor(initialType))
  const initialDuration = editEvent?.durationMinutes ?? draft.durationMinutes
  const editNote = editEvent?.note ?? ""
  const spitMatched = editEvent?.type === "spit_up" && spitLevels.includes(editNote)

  const [recordTimestamp, setRecordTimestamp] = useState(
    editing && editEvent ? timestampOfEvent(editing.date, editEvent.time) : latestTimestamp(data)
  )
  const [addType, setAddType] = useState<AddType>(initialType)
  const [showMoreTypes, setShowMoreTypes] = useState(!commonTypes.some(option => option.value === initialType))
  const [breastMilkUnit, setBreastMilkUnit] = useState<BreastMilkUnit>(initialUnit)
  const [amountText, setAmountText] = useState("")
  const [amountValue, setAmountValue] = useState(initialAmount)
  const [durationMinutes, setDurationMinutes] = useState("")
  const [durationValue, setDurationValue] = useState(initialDuration)
  const [sleepValue, setSleepValue] = useState(editEvent?.type === "sleep" ? (editEvent.durationMinutes ?? 90) : 90)
  const [cryingValue, setCryingValue] = useState(editEvent?.type === "crying" ? (editEvent.durationMinutes ?? 10) : 10)
  const [solidFoodName, setSolidFoodName] = useState(editEvent?.type === "solid_food" && editEvent.name ? editEvent.name : (solidFoodPresets[0] ?? ""))
  const [medicineName, setMedicineName] = useState(editEvent?.type === "medicine" ? (editEvent.name ?? "") : "")
  const [medicineDose, setMedicineDose] = useState(editEvent?.type === "medicine" ? (editEvent.dose ?? "") : "")
  const [temperatureValue, setTemperatureValue] = useState(editEvent?.temperature ?? 37)
  const [temperatureSite, setTemperatureSite] = useState<TemperatureSite>(editEvent?.temperatureSite ?? "axillary")
  const [vaccineName, setVaccineName] = useState(editEvent?.type === "vaccine" ? (editEvent.name ?? "") : "")
  const [vaccineDose, setVaccineDose] = useState(editEvent?.type === "vaccine" ? (editEvent.dose ?? "") : i18n.presets.vaccineDose(1))
  const [milestoneName, setMilestoneName] = useState(editEvent?.type === "milestone" ? (editEvent.name ?? "") : (milestonePresets[0] ?? ""))
  const [spitLevel, setSpitLevel] = useState(spitMatched ? editNote : (spitLevels[0] ?? ""))
  const [supplementName, setSupplementName] = useState(editEvent?.type === "supplement" ? (editEvent.name ?? "") : draft.supplementName)
  const [lengthCm, setLengthCm] = useState("")
  const [lengthValue, setLengthValue] = useState(55)
  const [weightKg, setWeightKg] = useState("")
  const [weightValue, setWeightValue] = useState(4)
  const [headCm, setHeadCm] = useState("")
  const [headValue, setHeadValue] = useState(38)
  const [note, setNote] = useState(spitMatched ? "" : editNote)
  const [isSaving, setIsSaving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    let cancelled = false
    loadFeedingData().then(next => {
      if (cancelled) return
      setData(next)
      setLengthCm("")
      setWeightKg("")
      setHeadCm("")
      setLengthValue(next.baby.currentLengthCm || 55)
      setWeightValue(next.baby.currentWeightKg || 4)
      setHeadValue(next.baby.currentHeadCm || 38)
      setIsLoaded(true)
    }).catch(error => {
      console.error("加载喂养数据失败", error)
      if (!cancelled) setIsLoaded(true)
    })
    return () => { cancelled = true }
  }, [])

  function clearCommonInputs() {
    setAmountText("")
    setDurationMinutes("")
    setNote("")
  }

  function selectType(next: AddType) {
    setAddType(next)
    const rememberedAmount = draft.amounts[next]
    setAmountValue(rememberedAmount ?? defaultAmountFor(next))
    if (next === "breast_milk") setDurationValue(draft.durationMinutes)
  }

  function effectiveAmount() {
    return numberOrUndefined(amountText) ?? Math.round(amountValue)
  }

  function effectiveDuration() {
    return numberOrUndefined(durationMinutes) ?? Math.round(durationValue)
  }

  function effectiveLengthCm() {
    return numberOrUndefined(lengthCm) ?? Math.round(lengthValue * 10) / 10
  }

  function effectiveWeightKg() {
    return numberOrUndefined(weightKg) ?? Math.round(weightValue * 10) / 10
  }

  function effectiveHeadCm() {
    return numberOrUndefined(headCm) ?? Math.round(headValue * 10) / 10
  }

  /** 把当前表单的「可复用值」落盘，下次打开直接带入。 */
  function persistDraft() {
    const amounts = { ...draft.amounts }
    let nextDuration = draft.durationMinutes
    if (addType === "breast_milk") {
      if (breastMilkUnit === "ml") amounts.breast_milk = effectiveAmount()
      else nextDuration = effectiveDuration()
    } else if (addType === "formula" || addType === "water" || addType === "solid_food") {
      amounts[addType] = effectiveAmount()
    }
    const next: AddDraft = {
      addType,
      breastMilkUnit,
      amounts,
      durationMinutes: nextDuration,
      supplementName: supplementName.trim() || "AD",
    }
    setDraft(next)
    writeAddDraft(next)
  }

  /** 表单当前选中的类型 → 写入事件的类型（亲喂 = 母乳 + 分钟）。 */
  function selectedFeedType(): FeedType {
    if (addType === "breast_milk") return breastMilkUnit === "ml" ? "breast_milk" : "direct_breastfeeding"
    return addType as FeedType
  }

  /** 用当前表单拼事件；新增与编辑共用这一份。 */
  function eventFromForm(type: FeedType): FeedEvent {
    const event: FeedEvent = { id: editEvent?.id ?? createEventId(), time: timeStringFromTimestamp(recordTimestamp), type }
    const noteText = note.trim()
    if (noteText) event.note = noteText
    switch (type) {
      case "breast_milk":
      case "formula":
      case "water":
      case "unknown_milk":
        event.amount = effectiveAmount()
        event.unit = "ml"
        break
      case "direct_breastfeeding":
        event.durationMinutes = effectiveDuration()
        break
      case "solid_food":
        event.name = solidFoodName.trim() || i18n.types.solid_food
        event.amount = effectiveAmount()
        event.unit = "g"
        break
      case "sleep":
        event.durationMinutes = Math.round(sleepValue)
        break
      case "crying":
        event.durationMinutes = Math.round(cryingValue)
        break
      case "urination":
        if (!noteText) event.note = i18n.types.urination
        break
      case "bowel_movement":
        if (!noteText) event.note = i18n.types.bowel_movement
        break
      case "spit_up":
        if (!noteText) event.note = spitLevel
        break
      case "medicine":
        event.name = medicineName.trim() || i18n.types.medicine
        if (medicineDose.trim()) event.dose = medicineDose.trim()
        break
      case "supplement":
        event.name = supplementName.trim() || "AD"
        break
      case "temperature":
        event.temperature = Math.round(temperatureValue * 10) / 10
        event.temperatureSite = temperatureSite
        break
      case "vaccine":
        event.name = vaccineName.trim() || i18n.types.vaccine
        if (vaccineDose.trim()) event.dose = vaccineDose.trim()
        break
      case "milestone":
        event.name = milestoneName.trim() || i18n.types.milestone
        break
      case "unknown":
        event.amount = effectiveAmount()
        event.unit = "ml"
        break
      default:
        break
    }
    // 保留原记录上表单不展示的标记
    if (editEvent?.isNight) event.isNight = true
    if (editEvent?.uncertain) event.uncertain = true
    return event
  }

  async function saveGrowth(kind: "length" | "weight" | "head") {
    const next = updateBabyMeasurements(data, {
      currentLengthCm: kind === "length" ? effectiveLengthCm() : undefined,
      currentLengthMeasuredAt: dateString(recordTimestamp),
      currentWeightKg: kind === "weight" ? effectiveWeightKg() : undefined,
      currentWeightMeasuredAt: dateString(recordTimestamp),
      currentHeadCm: kind === "head" ? effectiveHeadCm() : undefined,
      currentHeadMeasuredAt: dateString(recordTimestamp),
    })
    setData(await saveFeedingData(next))
    persistDraft()
    setToast(i18n.add.savedGrowth(i18n.growth[kind]))
    if (typeof onSaved === "function") onSaved(dateString(recordTimestamp))
  }

  async function save() {
    if (isSaving) return
    if (isGrowth) {
      setIsSaving(true)
      try {
        await saveGrowth(addType as "length" | "weight" | "head")
      } catch (error) {
        console.error("保存生长记录失败", error)
        setToast(i18n.common.saveFailed)
      } finally {
        setIsSaving(false)
      }
      return
    }
    setIsSaving(true)
    try {
      const event = eventFromForm(selectedFeedType())
      const date = dateString(recordTimestamp)
      const next = editing
        ? editing.date === date
          ? replaceEventById(data, editing.date, editing.id, event)
          : moveEventById(data, editing.date, editing.id, date, event)
        : upsertEvent(data, date, event)
      if (editing && next === data) {
        // 记录已被其他设备删掉：不要再写回旧快照
        setToast(i18n.edit.missing)
        if (typeof onSaved === "function") onSaved(date)
        if (typeof onCancel === "function") onCancel()
        return
      }
      setData(await saveFeedingData(next))
      if (editing) {
        // 编辑：不写 draft，不留在页面，直接关掉
        setToast(i18n.edit.saved)
        if (typeof onSaved === "function") onSaved(date)
        if (typeof onCancel === "function") onCancel()
        return
      }
      persistDraft()
      clearCommonInputs()
      if (typeof onSaved === "function") onSaved(date)
      // 新增：保存成功后直接关页；没有关闭回调时（例如历史页）不弹 toast，由调用方处理
      if (typeof onCancel === "function") onCancel()
      else if (typeof onSaved !== "function") setToast(i18n.add.savedAt(date, selectedOption(addType).label))
    } catch (error) {
      console.error("保存记录失败", error)
      setToast(i18n.common.saveFailed)
    } finally {
      setIsSaving(false)
    }
  }

  async function deleteRecord() {
    if (!editing) return
    const confirmed = await Dialog.confirm({
      title: i18n.common.deleteTitle,
      message: i18n.edit.deleteMessage,
      confirmLabel: i18n.common.delete,
      cancelLabel: i18n.common.cancel,
    })
    if (!confirmed) return
    setIsDeleting(true)
    try {
      const next = removeEventById(data, editing.date, editing.id)
      if (next === data) {
        setToast(i18n.edit.missing)
        if (typeof onCancel === "function") onCancel()
        return
      }
      setData(await saveFeedingData(next))
      if (typeof onSaved === "function") onSaved(editing.date)
      if (typeof onCancel === "function") onCancel()
    } catch (error) {
      console.error("删除记录失败", error)
      setToast(i18n.common.saveFailed)
    } finally {
      setIsDeleting(false)
    }
  }

  if (!isLoaded) {
    return (
      <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background={C.page}>
        <Rectangle fill={C.page} ignoresSafeArea />
        <VStack spacing={12} padding={24} frame={{ maxWidth: "infinity", minHeight: 520, alignment: "center" }}>
          <Image systemName="icloud.fill" font={f(28)} frame={{ width: 28, height: 28 }} renderingMode="template" foregroundStyle="#2563EB" />
          <Text font={f(17)} bold foregroundStyle={C.primaryText}>{i18n.app.syncing}</Text>
        </VStack>
      </ZStack>
    )
  }

  const selected = selectedOption(addType)
  const isGrowth = addType === "length" || addType === "weight" || addType === "head"

  const saveBar = (
    <BottomActionBar fullWidth>
      {isSaving ? (
        <HStack spacing={8} padding={{ vertical: 12 }} frame={{ maxWidth: "infinity", alignment: "center" }}>
          <ProgressView />
          <Text font={f(15)} bold foregroundStyle={C.mutedText}>{i18n.common.saving}</Text>
        </HStack>
      ) : (
        <GlassPrimaryButton title={editing ? i18n.edit.save : i18n.common.saveRecord} systemImage="checkmark" action={save} />
      )}
    </BottomActionBar>
  )

  return (
    <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background={C.page}>
      <Rectangle fill={C.page} ignoresSafeArea />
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
        safeAreaInset={{ bottom: { spacing: 0, content: saveBar } }}
      >
        <VStack alignment="leading" spacing={16} padding={16} background={C.page} frame={{ maxWidth: "infinity", minHeight: 760, alignment: "topLeading" }}>
          <HeaderCard
            data={data}
            title={editing ? i18n.edit.title : i18n.add.headerTitle}
            subtitle={editing ? i18n.edit.subtitle : i18n.add.headerSubtitle}
          />

          <Card>
            <VStack alignment="leading" spacing={4}>
              <Text font={f(18)} bold foregroundStyle={C.primaryText}>{i18n.add.recordType}</Text>
              <Text font={f(12)} foregroundStyle={C.mutedText}>{i18n.add.recordTypeHint}</Text>
            </VStack>
            <TypeGrid options={commonTypes} selectedType={addType} setType={selectType} />
            <HStack spacing={6} frame={{ maxWidth: "infinity" }} contentShape="rect" onTapGesture={() => setShowMoreTypes(!showMoreTypes)}>
              <Text font={f(12)} bold foregroundStyle={C.mutedText}>{i18n.add.moreTypes(moreTypes.length)}</Text>
              <Image systemName={showMoreTypes ? "chevron.up" : "chevron.down"} font={f(11)} foregroundStyle={C.faintText} />
              <Spacer />
            </HStack>
            {showMoreTypes ? <TypeGrid options={moreTypes} selectedType={addType} setType={selectType} /> : null}
          </Card>

          <Card>
            <HStack>
              <VStack alignment="leading" spacing={4}>
                <HStack spacing={8}>
                  <Text font={f(20)}>{selected.emoji}</Text>
                  <Text font={f(18)} bold foregroundStyle={C.primaryText}>{selected.label}</Text>
                </HStack>
                <Text font={f(12)} foregroundStyle={C.mutedText}>{selected.caption}</Text>
              </VStack>
              <Spacer />
            </HStack>
            <Divider />
            <DatePicker
              title={isGrowth ? i18n.add.date : i18n.add.dateTime}
              value={recordTimestamp}
              onChanged={setRecordTimestamp}
              displayedComponents={isGrowth ? ["date"] : ["date", "hourAndMinute"]}
            />

            {addType === "breast_milk" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <SegmentedControl
                  items={[
                    { id: "ml", title: i18n.add.tabMl },
                    { id: "minutes", title: i18n.add.tabMin, tint: brand.purple },
                  ]}
                  selected={breastMilkUnit}
                  onSelected={id => setBreastMilkUnit(id === "ml" ? "ml" : "minutes")}
                />
                {breastMilkUnit === "ml" ? (
                  <SliderField title={i18n.add.breastMilkAmount} value={amountValue} unit={i18n.units.ml} min={30} max={240} step={5} color="#EC4899" onChanged={setAmountValue} quickValues={[60, 90, 120, 160, 180]} />
                ) : (
                  <SliderField title={i18n.add.directMinutes} value={durationValue} unit={i18n.units.minuteShort} min={5} max={60} step={5} color="#8B5CF6" onChanged={setDurationValue} quickValues={[10, 15, 20, 30]} />
                )}
                {breastMilkUnit === "ml"
                  ? <LabeledTextField label={i18n.add.overrideMl} value={amountText} onChanged={setAmountText} prompt={`${Math.round(amountValue)} ${i18n.units.ml}`} />
                  : <LabeledTextField label={i18n.add.overrideMin} value={durationMinutes} onChanged={setDurationMinutes} prompt={`${Math.round(durationValue)} ${i18n.units.minuteShort}`} />}
              </VStack>
            ) : null}

            {addType === "formula" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <SliderField title={i18n.add.formulaAmount} value={amountValue} unit={i18n.units.ml} min={30} max={240} step={10} color="#F59E0B" onChanged={setAmountValue} quickValues={[90, 120, 160, 180, 210]} />
                <LabeledTextField label={i18n.add.overrideMl} value={amountText} onChanged={setAmountText} prompt={`${Math.round(amountValue)} ${i18n.units.ml}`} />
              </VStack>
            ) : null}

            {addType === "water" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <SliderField title={i18n.add.waterAmount} value={amountValue} unit={i18n.units.ml} min={10} max={240} step={10} color="#0EA5E9" onChanged={setAmountValue} quickValues={[30, 60, 90, 120]} />
              </VStack>
            ) : null}

            {addType === "solid_food" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <PresetChips title={i18n.types.solid_food} values={solidFoodPresets} value={solidFoodName} color="#F97316" onSelected={setSolidFoodName} />
                <LabeledTextField label={i18n.add.foodName} value={solidFoodName} onChanged={setSolidFoodName} prompt={i18n.add.foodPrompt} />
                <SliderField title={i18n.add.solidAmount} value={amountValue} unit={i18n.units.g} min={5} max={200} step={5} color="#F97316" onChanged={setAmountValue} quickValues={[20, 30, 50, 80]} />
              </VStack>
            ) : null}

            {addType === "sleep" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <SliderField title={i18n.add.sleepDuration} value={sleepValue} unit={i18n.units.minuteShort} min={10} max={240} step={10} color="#6366F1" onChanged={setSleepValue} quickValues={[30, 60, 90, 120]} caption={i18n.add.sleepCaption} />
              </VStack>
            ) : null}

            {addType === "crying" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <SliderField title={i18n.add.cryingDuration} value={cryingValue} unit={i18n.units.minuteShort} min={5} max={120} step={5} color="#EAB308" onChanged={setCryingValue} quickValues={[5, 10, 20, 30]} />
              </VStack>
            ) : null}

            {addType === "spit_up" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <PresetChips title={i18n.add.spitLevel} values={spitLevels} value={spitLevel} color="#FB7185" onSelected={setSpitLevel} />
              </VStack>
            ) : null}

            {addType === "medicine" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                {medicinePresets.length > 0 ? <PresetChips title={i18n.add.medicineName} values={medicinePresets} value={medicineName} color="#DC2626" onSelected={setMedicineName} /> : null}
                <LabeledTextField label={i18n.add.medicineName} value={medicineName} onChanged={setMedicineName} prompt={i18n.add.medicinePrompt} />
                <LabeledTextField label={i18n.add.medicineDose} value={medicineDose} onChanged={setMedicineDose} prompt={i18n.add.dosePrompt} />
              </VStack>
            ) : null}

            {addType === "temperature" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <SegmentedControl
                  items={temperatureSites.map(site => ({ id: site.id, title: site.title }))}
                  selected={temperatureSite}
                  onSelected={id => setTemperatureSite(id as TemperatureSite)}
                />
                <SliderField title={i18n.add.temperature} value={temperatureValue} unit={i18n.units.celsius} min={35} max={41} step={0.1} precision={1} color="#EF4444" onChanged={setTemperatureValue} quickValues={[36.5, 37, 37.5, 38.5]} />
              </VStack>
            ) : null}

            {addType === "vaccine" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <LabeledTextField label={i18n.add.vaccineName} value={vaccineName} onChanged={setVaccineName} prompt={i18n.add.vaccinePrompt} />
                <LabeledTextField label={i18n.add.vaccineDose} value={vaccineDose} onChanged={setVaccineDose} prompt={i18n.presets.vaccineDose(1)} />
              </VStack>
            ) : null}

            {addType === "milestone" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <PresetChips title={i18n.add.milestoneTitle} values={milestonePresets} value={milestoneName} color="#14B8A6" onSelected={setMilestoneName} />
                <LabeledTextField label={i18n.history.name} value={milestoneName} onChanged={setMilestoneName} prompt={milestonePresets[0] ?? ""} />
              </VStack>
            ) : null}

            {addType === "supplement" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <HStack spacing={8} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                  <OptionPill title="💊 AD" selected={supplementName === "AD"} color="#10B981" action={() => setSupplementName("AD")} />
                  <OptionPill title="☀️ D3" selected={supplementName === "D3"} color="#10B981" action={() => setSupplementName("D3")} />
                  <OptionPill title={i18n.presets.supplementOther} selected={supplementName !== "AD" && supplementName !== "D3"} color="#10B981" action={() => setSupplementName("")} />
                </HStack>
                <LabeledTextField label={i18n.add.supplementName} value={supplementName} onChanged={setSupplementName} prompt="AD / D3" />
              </VStack>
            ) : null}

            {addType === "length" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <SliderField title={i18n.growth.length} value={lengthValue} unit={i18n.units.cm} min={45} max={90} step={0.5} precision={1} color="#6366F1" onChanged={setLengthValue} quickValues={[52, 55, 58, 60]} />
                <LabeledTextField label={i18n.add.overrideCm} value={lengthCm} onChanged={setLengthCm} prompt={`${Math.round(lengthValue * 10) / 10} ${i18n.units.cm}`} />
              </VStack>
            ) : null}

            {addType === "weight" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <SliderField title={i18n.growth.weight} value={weightValue} unit={i18n.units.kg} min={2.5} max={12} step={0.1} precision={1} color="#0F766E" onChanged={setWeightValue} quickValues={[3.5, 4, 4.5, 5]} />
                <LabeledTextField label={i18n.add.overrideKg} value={weightKg} onChanged={setWeightKg} prompt={`${Math.round(weightValue * 10) / 10} ${i18n.units.kg}`} />
              </VStack>
            ) : null}

            {addType === "head" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <SliderField title={i18n.growth.head} value={headValue} unit={i18n.units.cm} min={30} max={52} step={0.5} precision={1} color="#7C3AED" onChanged={setHeadValue} quickValues={[35, 38, 40, 42]} />
                <LabeledTextField label={i18n.add.overrideCm} value={headCm} onChanged={setHeadCm} prompt={`${Math.round(headValue * 10) / 10} ${i18n.units.cm}`} />
              </VStack>
            ) : null}

            {addType === "unknown_milk" || addType === "unknown" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <SliderField title={i18n.add.amount} value={amountValue} unit={i18n.units.ml} min={0} max={240} step={10} color="#64748B" onChanged={setAmountValue} quickValues={[30, 60, 90, 120]} />
              </VStack>
            ) : null}

            {addType === "urination" ? <PassiveHint title={`💧 ${i18n.types.urination}`} value={i18n.common.recordOnce} color="#0EA5E9" /> : null}
            {addType === "bowel_movement" ? <PassiveHint title={`💩 ${i18n.types.bowel_movement}`} value={i18n.common.recordOnce} color="#92400E" /> : null}

            <LabeledTextField label={i18n.add.note} value={note} onChanged={setNote} prompt={i18n.add.notePrompt} />

            {editing ? (
              isDeleting ? (
                <HStack spacing={8} padding={{ vertical: 12 }} frame={{ maxWidth: "infinity", alignment: "center" }}>
                  <ProgressView />
                  <Text font={f(15)} bold foregroundStyle={C.mutedText}>{i18n.common.deleting}</Text>
                </HStack>
              ) : (
                <Button
                  title={i18n.edit.delete}
                  systemImage="trash"
                  role="destructive"
                  buttonStyle="borderless"
                  frame={{ maxWidth: "infinity" }}
                  action={deleteRecord}
                />
              )
            ) : null}
          </Card>
        </VStack>
      </ScrollView>
    </ZStack>
  )
}

export default FeedingConfigView
