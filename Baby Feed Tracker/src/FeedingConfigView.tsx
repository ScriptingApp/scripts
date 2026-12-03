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
  useRef,
  useEffect,
} from "scripting"
import type { FeedEvent, FeedingData, TemperatureSite } from "./types"
import { editEventFields, eventFields } from "./eventForm"
import { spitLevelValues } from "./spitUp"
import { emptyData, addEventRecord, cachedFeedingData, createEventId, isStaleDataError, loadFeedingData, removeEventRecord, saveEventMove, updateBabyRecord, updateEventRecord } from "./store"
import type { EventMove } from "./eventMove"
import { changeGrowth, growthValue, type GrowthKind } from "./growth"
import { seedForNewRecord, seedForType, seedFromDraft, seedFromEvent, type AddType, type BreastMilkUnit, type FormSeed } from "./formSeed"
import { C, brand, f } from "./theme"
import { type AddDraft, readAddDraft, writeAddDraft } from "./addDraft"
import { BottomActionBar } from "./components/BottomActionBar"
import { GlassPrimaryButton } from "./components/GlassActionButton"
import { SegmentedControl } from "./components/SegmentedControl"
import { getI18n } from "./i18n"

const i18n = getI18n()

export type { AddType } from "./formSeed"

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
]

const commonTypes = addTypeOptions.filter(option => option.common)
const moreTypes = addTypeOptions.filter(option => !option.common)
/** 编辑已有记录时只展示事件类型：生长项不是事件，选了会保存到错误的链路。 */
const eventMoreTypes = moreTypes.filter(option => option.value !== "length" && option.value !== "weight" && option.value !== "head")

const solidFoodPresets = i18n.presets.solidFood
const medicinePresets: string[] = i18n.presets.medicine
const milestonePresets = i18n.presets.milestone
const spitLevels = i18n.presets.spitLevel
const temperatureSites: Array<{ id: TemperatureSite; title: string }> = [
  { id: "axillary", title: i18n.temperatureSites.axillary },
  { id: "ear", title: i18n.temperatureSites.ear },
  { id: "forehead", title: i18n.temperatureSites.forehead },
]

function numberOrUndefined(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return undefined
  const number = Number(trimmed)
  return Number.isFinite(number) ? number : undefined
}

function pad(n: number) {
  return n < 10 ? `0${n}` : `${n}`
}

/** 2.5 这类步进值：不要显示成 2.5000000001，也不四舍五入成 3。 */
function formatAmount(value: number) {
  return Number.isInteger(value) ? `${value}` : `${Number(value.toFixed(1))}`
}

function dateString(timestamp: number) {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function timeStringFromTimestamp(timestamp: number) {
  const date = new Date(timestamp)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function selectedOption(type: AddType) {
  return addTypeOptions.find(item => item.value === type) ?? addTypeOptions[0]
}

function timestampOfEvent(date: string, time?: string | null) {
  const [year, month, day] = date.split("-").map(Number)
  const [hour, minute] = (time ?? "00:00").split(":").map(Number)
  if (!year || !month || !day) return Date.now()
  return new Date(year, month - 1, day, hour || 0, minute || 0).getTime()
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
        <OptionPill key={`${value}`} title={`${value}${props.unit}`} selected={props.value === value} color={props.color} action={() => props.onChanged(value)} />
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
  const displayValue = props.precision == null ? props.value : Number(props.value.toFixed(props.precision))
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
          {displayValue}{props.unit}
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
      {props.quickValues ? <QuickOptions values={props.quickValues} value={displayValue} unit={props.unit} onChanged={props.onChanged} color={props.color} /> : null}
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
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const seeded = useRef(false)
  const [toast, setToast] = useState<string | null>(null)

  // 初值：编辑用被点的那条记录；新建先用「上次设置」兜底，data 到位后再换成「上一条记录」。
  const [draft, setDraft] = useState<AddDraft>(() => readAddDraft())
  const initialSeed: FormSeed = editEvent ? seedFromEvent(editEvent, draft) : seedFromDraft(draft, props.initialType)

  // 新建时时间固定为「打开这个表单的时刻」：不跟上一条记录，也不在保存时重算，
  // 否则用户手选了时间也会被覆盖。
  const [openedAt] = useState(() => Date.now())
  // 新增的事件 id 在打开表单时定下：保存重试沿用同一个 id，写前重读时能认出「上次其实已落盘」，不会重置
  const [newEventId] = useState(() => createEventId())
  const originalTimestamp = editing ? timestampOfEvent(editing.date, editing.event.time) : openedAt
  const [recordTimestamp, setRecordTimestamp] = useState(originalTimestamp)
  const [hasTime, setHasTime] = useState(!editEvent || editEvent.time != null)
  const [addType, setAddType] = useState<AddType>(initialSeed.addType)
  const [showMoreTypes, setShowMoreTypes] = useState(!commonTypes.some(option => option.value === initialSeed.addType))
  const [breastMilkUnit, setBreastMilkUnit] = useState<BreastMilkUnit>(initialSeed.breastMilkUnit)
  const [amountText, setAmountText] = useState("")
  const [amountValue, setAmountValue] = useState(initialSeed.amount)
  const [durationMinutes, setDurationMinutes] = useState("")
  const [durationValue, setDurationValue] = useState(initialSeed.durationMinutes)
  const [sleepValue, setSleepValue] = useState(initialSeed.sleepMinutes)
  const [sleepText, setSleepText] = useState("")
  const [cryingValue, setCryingValue] = useState(initialSeed.cryingMinutes)
  const [solidFoodName, setSolidFoodName] = useState(initialSeed.solidFoodName)
  const [medicineName, setMedicineName] = useState(initialSeed.medicineName)
  const [medicineDose, setMedicineDose] = useState(initialSeed.medicineDose)
  const [temperatureValue, setTemperatureValue] = useState(initialSeed.temperature)
  const [temperatureSite, setTemperatureSite] = useState<TemperatureSite | null>(initialSeed.temperatureSite)
  const [vaccineName, setVaccineName] = useState(initialSeed.vaccineName)
  const [vaccineDose, setVaccineDose] = useState(initialSeed.vaccineDose)
  const [milestoneName, setMilestoneName] = useState(initialSeed.milestoneName)
  const [spitLevel, setSpitLevel] = useState(initialSeed.spitLevel)
  const [supplementName, setSupplementName] = useState(initialSeed.supplementName)
  const [lengthCm, setLengthCm] = useState("")
  const [lengthValue, setLengthValue] = useState(55)
  const [weightKg, setWeightKg] = useState("")
  const [weightValue, setWeightValue] = useState(4)
  const [headCm, setHeadCm] = useState("")
  const [headValue, setHeadValue] = useState(38)
  const [note, setNote] = useState(initialSeed.note)
  const [isSaving, setIsSaving] = useState(false)
  const savingRef = useRef(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [pendingMove, setPendingMove] = useState<EventMove | null>(null)
  const isGrowth = addType === "length" || addType === "weight" || addType === "head"

  useEffect(() => {
    let cancelled = false
    setLoadFailed(false)
    readForForm().then(next => {
      if (cancelled) return
      setData(next)
      // Only the first successful read seeds a new form; retries must preserve unsaved input.
      if (!seeded.current) {
        seeded.current = true
        if (!editing) applySeed(seedForNewRecord(next, draft, props.initialType))
        setLengthValue(next.baby.currentLengthCm || 55)
        setWeightValue(next.baby.currentWeightKg || 4)
        setHeadValue(next.baby.currentHeadCm || 38)
      }
      setIsLoaded(true)
    }).catch(error => {
      console.error("加载喂养数据失败", error)
      if (!cancelled) setLoadFailed(true)
    })
    return () => { cancelled = true }
  }, [loadAttempt])

  /**
   * 每次打开表单都读一次云端：初值与保存基准都得是最新的真相。
   * 强制刷新失败（离线）时直接退回进程内缓存，不再多跑一次超时；缓存也没有才报错让用户重试。
   */
  async function readForForm(): Promise<FeedingData> {
    try {
      return await loadFeedingData({ strict: true, force: true })
    } catch (error) {
      console.error("云端读取失败，退回缓存", error)
      const cached = cachedFeedingData()
      if (cached) return cached
      return await loadFeedingData({ strict: true })
    }
  }

  /** 回填类型和数值，不重置表单时间。 */
  function applySeed(seed: FormSeed) {
    setAddType(seed.addType)
    setShowMoreTypes(!commonTypes.some(option => option.value === seed.addType))
    setBreastMilkUnit(seed.breastMilkUnit)
    setAmountText("")
    setAmountValue(seed.amount)
    setDurationMinutes("")
    setDurationValue(seed.durationMinutes)
    setSleepValue(seed.sleepMinutes)
    setSleepText("")
    setCryingValue(seed.cryingMinutes)
    setSolidFoodName(seed.solidFoodName)
    setMedicineName(seed.medicineName)
    setMedicineDose(seed.medicineDose)
    setTemperatureValue(seed.temperature)
    setTemperatureSite(seed.temperatureSite)
    setVaccineName(seed.vaccineName)
    setVaccineDose(seed.vaccineDose)
    setMilestoneName(seed.milestoneName)
    setSpitLevel(seed.spitLevel)
    setSupplementName(seed.supplementName)
    setNote(seed.note)
  }

  function clearCommonInputs() {
    setAmountText("")
    setDurationMinutes("")
    setNote("")
  }

  /** 切换类型：用该类型最近一条记录回填，没有记录时才用上次设置。 */
  function selectType(next: AddType) {
    if (next === addType) return
    const seed = editing && next === initialSeed.addType ? initialSeed : seedForType(data, draft, next)
    setAddType(next)
    setShowMoreTypes(!commonTypes.some(option => option.value === next))
    setBreastMilkUnit(seed.breastMilkUnit)
    setAmountText("")
    setAmountValue(seed.amount)
    setDurationMinutes("")
    setDurationValue(seed.durationMinutes)
    setSleepValue(seed.sleepMinutes)
    setSleepText("")
    setCryingValue(seed.cryingMinutes)
    setSolidFoodName(seed.solidFoodName)
    setMedicineName(seed.medicineName)
    setMedicineDose(seed.medicineDose)
    setTemperatureValue(seed.temperature)
    setTemperatureSite(seed.temperatureSite)
    setVaccineName(seed.vaccineName)
    setVaccineDose(seed.vaccineDose)
    setMilestoneName(seed.milestoneName)
    setSpitLevel(seed.spitLevel)
    setSupplementName(seed.supplementName)
  }

  function effectiveAmount() {
    return numberOrUndefined(amountText) ?? amountValue
  }

  function effectiveDuration() {
    return numberOrUndefined(durationMinutes) ?? durationValue
  }

  function effectiveSleep() {
    return numberOrUndefined(sleepText) ?? sleepValue
  }

  /** 辅食口径：新记录按克；历史记录可能存成「次」或 ml。滑块的最小值与步长同值。 */
  function solidFoodStep() {
    if (editEvent?.type !== "solid_food") return 2.5
    if (editEvent.unit === "piece") return 1
    if (editEvent.unit === "ml") return 5
    return 2.5
  }

  function solidFoodUnit() {
    if (editEvent?.type !== "solid_food") return i18n.units.g
    if (editEvent.unit === "piece") return i18n.units.timesUnit
    if (editEvent.unit === "ml") return i18n.units.ml
    return i18n.units.g
  }

  function solidFoodQuickValues() {
    if (editEvent?.type !== "solid_food") return [2.5, 5, 10, 20]
    if (editEvent.unit === "piece") return [1, 2, 3, 4]
    if (editEvent.unit === "ml") return [10, 20, 30, 50]
    return [2.5, 5, 10, 20]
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

  function currentForm(): FormSeed {
    return {
      addType, breastMilkUnit, amount: effectiveAmount(), durationMinutes: effectiveDuration(),
      sleepMinutes: effectiveSleep(), cryingMinutes: cryingValue, solidFoodName, medicineName, medicineDose,
      temperature: temperatureValue, temperatureSite, vaccineName, vaccineDose, milestoneName,
      spitLevel, supplementName, note,
    }
  }

  function formTime(): string | null {
    if (!hasTime) return null
    const time = timeStringFromTimestamp(recordTimestamp)
    return editEvent?.time != null && time === timeStringFromTimestamp(originalTimestamp) ? editEvent.time : time
  }

  /** 保存/删除失败统一提示：版本冲突时顺手回读，避免再点一次仍然失败。 */
  async function reportSaveError(error: unknown) {
    if (!isStaleDataError(error)) {
      setToast(i18n.common.saveFailed)
      return
    }
    setToast(i18n.common.refreshNeeded)
    try {
      setData(await loadFeedingData({ force: true, strict: true }))
    } catch (reloadError) {
      console.error("回读数据失败", reloadError)
      setIsLoaded(false)
      setLoadFailed(true)
    }
  }

  async function saveGrowth(kind: GrowthKind) {
    const date = dateString(recordTimestamp)
    const text = kind === "length" ? lengthCm : kind === "weight" ? weightKg : headCm
    const fallback = kind === "length" ? effectiveLengthCm() : kind === "weight" ? effectiveWeightKg() : effectiveHeadCm()
    const value = text.trim() ? growthValue(text) : fallback
    if (value == null) { setToast(i18n.growth.invalidValue); return }
    // 读改写：生长值基于刚读到的宝宝信息计算，避免用旧快照覆盖别处写入
    const saved = await updateBabyRecord(baby => changeGrowth(baby, kind, undefined, { date, value, note: note.trim() }))
    if (!saved.applied) { setToast(i18n.growth.invalidValue); return }
    setData(saved.data)
    persistDraft()
    setToast(i18n.add.savedGrowth(i18n.growth[kind]))
    onSaved?.(date)
    onCancel?.()
  }

  async function finishMove(move: EventMove) {
    setPendingMove(move)
    try {
      const saved = await saveEventMove(move)
      setPendingMove(null)
      if (!saved) {
        setToast(i18n.edit.missing)
        return
      }
      setData(saved)
      onSaved?.(move.to)
      onCancel?.()
    } catch (error) {
      console.error("移动记录未完成", error)
      setToast(i18n.edit.moveIncomplete)
    }
  }

  async function save() {
    if (savingRef.current || isDeleting) return
    savingRef.current = true
    setIsSaving(true)
    try {
      if (pendingMove) {
        await finishMove(pendingMove)
        return
      }
      if (isGrowth) {
        await saveGrowth(addType as GrowthKind)
        return
      }
      const timestamp = recordTimestamp
      const date = dateString(timestamp)
      const form = currentForm()
      const event = editEvent
        ? editEventFields(editEvent, initialSeed, form, formTime())
        : { ...eventFields(form), id: newEventId, time: formTime() }
      if (editing && date === editing.date && event === editEvent) {
        onCancel?.()
        return
      }
      if (editing && editing.date !== date) {
        await finishMove({ from: editing.date, to: date, id: editing.id, event })
        return
      }
      if (editing) {
        // 编辑：写前重读云端，只替换这一条；记录已被别处删掉时不要再写回旧快照
        const saved = await updateEventRecord(editing.date, editing.id, () => event)
        setData(saved.data)
        if (!saved.applied) {
          setToast(i18n.edit.missing)
          if (typeof onSaved === "function") onSaved(date)
          if (typeof onCancel === "function") onCancel()
          return
        }
        setToast(i18n.edit.saved)
        if (typeof onSaved === "function") onSaved(date)
        if (typeof onCancel === "function") onCancel()
        return
      }
      setData(await addEventRecord(date, event))
      persistDraft()
      clearCommonInputs()
      if (typeof onSaved === "function") onSaved(date)
      // 新增：保存成功后直接关页；没有关闭回调时（例如历史页）不弹 toast，由调用方处理
      if (typeof onCancel === "function") onCancel()
      else if (typeof onSaved !== "function") setToast(i18n.add.savedAt(date, selectedOption(addType).label))
    } catch (error) {
      console.error("保存记录失败", error)
      await reportSaveError(error)
    } finally {
      savingRef.current = false
      setIsSaving(false)
    }
  }

  async function deleteRecord() {
    if (!editing || pendingMove || savingRef.current || isDeleting) return
    const confirmed = await Dialog.confirm({
      title: i18n.common.deleteTitle,
      message: i18n.edit.deleteMessage,
      confirmLabel: i18n.common.delete,
      cancelLabel: i18n.common.cancel,
    })
    if (!confirmed || savingRef.current) return
    setIsDeleting(true)
    try {
      const saved = await removeEventRecord(editing.date, editing.id)
      setData(saved.data)
      if (!saved.applied) {
        setToast(i18n.edit.missing)
        if (typeof onCancel === "function") onCancel()
        return
      }
      if (typeof onSaved === "function") onSaved(editing.date)
      if (typeof onCancel === "function") onCancel()
    } catch (error) {
      console.error("删除记录失败", error)
      await reportSaveError(error)
    } finally {
      setIsDeleting(false)
    }
  }

  const isBusy = isSaving || isDeleting
  const cancelToolbar = onCancel ? {
    cancellationAction: <Button title={i18n.common.cancel} action={cancelForm} disabled={isBusy} />,
  } : undefined

  if (!isLoaded) {
    return (
      <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background={C.page}
        toolbar={cancelToolbar}
      >
        <Rectangle fill={C.page} ignoresSafeArea />
        <VStack spacing={12} padding={24} frame={{ maxWidth: "infinity", minHeight: 520, alignment: "center" }}>
          <Image systemName={loadFailed ? "icloud.slash" : "icloud.fill"} font={f(28)} frame={{ width: 28, height: 28 }} renderingMode="template" foregroundStyle="#2563EB" />
          <Text font={f(17)} bold foregroundStyle={C.primaryText}>{loadFailed ? i18n.app.syncFailed : i18n.app.syncing}</Text>
          {loadFailed ? <Button title={i18n.common.retry} action={() => setLoadAttempt(count => count + 1)} /> : null}
        </VStack>
      </ZStack>
    )
  }

  const selected = selectedOption(addType)
  /** 编辑已有记录时不能选生长项：它们不是事件。 */
  const moreOptions = editing ? eventMoreTypes : moreTypes

  async function cancelForm() {
    if (savingRef.current || isDeleting) return
    if (pendingMove) {
      const leave = await Dialog.confirm({
        title: i18n.edit.leaveMoveTitle,
        message: i18n.edit.leaveMoveMessage,
        confirmLabel: i18n.app.close,
        cancelLabel: i18n.common.cancel,
      })
      if (!leave || savingRef.current) return
    }
    onCancel?.()
  }

  const saveBar = (
    <BottomActionBar fullWidth>
      <GlassPrimaryButton
        title={pendingMove ? i18n.edit.retryMove : editing ? i18n.edit.save : i18n.common.saveRecord}
        action={save}
        disabled={isBusy}
        savingTitle={isSaving ? i18n.common.saving : undefined}
      />
    </BottomActionBar>
  )

  return (
    <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} background={C.page}
      toolbar={cancelToolbar}
    >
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
          {pendingMove ? (
            <Card><Text foregroundStyle={C.primaryText}>{i18n.edit.moveIncomplete}</Text></Card>
          ) : <>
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
              <Text font={f(12)} bold foregroundStyle={C.mutedText}>{i18n.add.moreTypes(moreOptions.length)}</Text>
              <Image systemName={showMoreTypes ? "chevron.up" : "chevron.down"} font={f(11)} foregroundStyle={C.faintText} />
              <Spacer />
            </HStack>
            {showMoreTypes ? <TypeGrid options={moreOptions} selectedType={addType} setType={selectType} /> : null}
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
              title={isGrowth || !hasTime ? i18n.add.date : i18n.add.dateTime}
              value={recordTimestamp}
              onChanged={setRecordTimestamp}
              displayedComponents={isGrowth || !hasTime ? ["date"] : ["date", "hourAndMinute"]}
            />
            {editing ? (
              <HStack>
                {!hasTime ? <Text font={f(12)} foregroundStyle={C.mutedText}>{i18n.edit.unknownTime}</Text> : null}
                <Button title={hasTime ? i18n.edit.clearTime : i18n.edit.setTime} action={() => setHasTime(!hasTime)} />
              </HStack>
            ) : null}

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
                <LabeledTextField label={i18n.add.overrideMl} value={amountText} onChanged={setAmountText} prompt={`${Math.round(amountValue)} ${i18n.units.ml}`} />
              </VStack>
            ) : null}

            {addType === "solid_food" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <PresetChips title={i18n.types.solid_food} values={solidFoodPresets} value={solidFoodName} color="#F97316" onSelected={setSolidFoodName} />
                <LabeledTextField label={i18n.add.foodName} value={solidFoodName} onChanged={setSolidFoodName} prompt={i18n.add.foodPrompt} />
                <SliderField title={i18n.add.solidAmount} value={amountValue}
                   unit={solidFoodUnit()}
                   min={solidFoodStep()} max={200} step={solidFoodStep()}
                   color="#F97316" onChanged={setAmountValue}
                   quickValues={solidFoodQuickValues()} />
                {solidFoodUnit() === i18n.units.timesUnit ? null : (
                  <LabeledTextField
                    label={editEvent?.type === "solid_food" && editEvent.unit === "ml" ? i18n.add.overrideMl : i18n.add.overrideG}
                    value={amountText}
                    onChanged={setAmountText}
                    prompt={`${formatAmount(amountValue)} ${solidFoodUnit()}`}
                  />
                )}
              </VStack>
            ) : null}

            {addType === "sleep" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <SliderField title={i18n.add.sleepDuration} value={sleepValue} unit={i18n.units.minuteShort} min={10} max={240} step={5} color="#6366F1" onChanged={setSleepValue} quickValues={[30, 60, 90, 120]} caption={i18n.add.sleepCaption} />
                <LabeledTextField label={i18n.add.overrideMin} value={sleepText} onChanged={setSleepText} prompt={`${Math.round(sleepValue)} ${i18n.units.minuteShort}`} />
              </VStack>
            ) : null}

            {addType === "crying" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <SliderField title={i18n.add.cryingDuration} value={cryingValue} unit={i18n.units.minuteShort} min={5} max={120} step={5} color="#EAB308" onChanged={setCryingValue} quickValues={[5, 10, 20, 30]} />
              </VStack>
            ) : null}

            {addType === "spit_up" ? (
              <VStack alignment="leading" spacing={12} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <Text font={f(12)} foregroundStyle={C.mutedText}>{i18n.add.spitLevel}</Text>
                <HStack spacing={8}>
                  {spitLevelValues.map(level => (
                    <OptionPill key={level} title={spitLevels[level]} selected={spitLevel === level} color="#FB7185"
                      action={() => setSpitLevel(editing && spitLevel === level ? null : level)} />
                  ))}
                </HStack>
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
                  selected={temperatureSite ?? ""}
                  onSelected={id => setTemperatureSite(editing && id === temperatureSite ? null : id as TemperatureSite)}
                />
                {temperatureValue != null ? (
                  <SliderField title={i18n.add.temperature} value={temperatureValue} unit={i18n.units.celsius} min={35} max={41} step={0.1} precision={1} color="#EF4444" onChanged={value => setTemperatureValue(Math.round(value * 10) / 10)} quickValues={[36.5, 37, 37.5, 38.5]} />
                ) : (
                  <HStack>
                    <PassiveHint title={i18n.add.temperature} value={i18n.common.notRecorded} />
                    <Button title={i18n.common.add} action={() => setTemperatureValue(37)} />
                  </HStack>
                )}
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
                  disabled={isSaving}
                />
              )
            ) : null}
          </Card>
          </>}
        </VStack>
      </ScrollView>
    </ZStack>
  )
}

export default FeedingConfigView
