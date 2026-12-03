/**
 * 「记录 ↔ 表单」的初值映射。
 * - 编辑：用被点的那条记录回填（不依赖顺序、不依赖缓存）。
 * - 新建：用这套类型最近的一条记录回填；类型取「上一条记录」。
 * 抽成纯函数，方便单独验证，也避免表单里散落一份份 if。
 */
import type { AddDraft } from "./addDraft"
import { isDirectBreastfeeding, timeMinutes, typeLabel } from "./format"
import { getI18n } from "./i18n"
import type { FeedEvent, FeedingData, SpitLevel, TemperatureSite } from "./types"
import { legacySpitLevel, spitLevelOf } from "./spitUp"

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

export type BreastMilkUnit = "ml" | "minutes"

/** 表单一次能带入的初值。新建与编辑共用，差别只在来源。 */
export type FormSeed = {
  addType: AddType
  breastMilkUnit: BreastMilkUnit
  amount: number
  /** 亲喂分钟数 */
  durationMinutes: number
  sleepMinutes: number
  cryingMinutes: number
  solidFoodName: string
  medicineName: string
  medicineDose: string
  temperature: number | null
  temperatureSite: TemperatureSite | null
  vaccineName: string
  vaccineDose: string
  milestoneName: string
  spitLevel: SpitLevel | null
  supplementName: string
  note: string
}

/** 生长项不是事件：编辑已有记录时不能选。 */
export const growthTypeValues: AddType[] = ["length", "weight", "head"]

const addTypeValues: AddType[] = [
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

export function isAddType(value?: string): value is AddType {
  return typeof value === "string" && (addTypeValues as string[]).includes(value)
}

export function defaultAmountFor(type: AddType) {
  if (type === "solid_food") return 30
  if (type === "water") return 100
  return 120
}

/** 事件 → 表单类型：亲喂在表单里是「母乳 + 分钟」。 */
export function addTypeOfEvent(event: FeedEvent): AddType {
  if (event.type === "direct_breastfeeding") return "breast_milk"
  return event.type as AddType
}

/** 事件 → 母乳的单位。旧数据里亲喂可能存成 breast_milk + 分钟。 */
export function unitOfEvent(event: FeedEvent): BreastMilkUnit {
  return isDirectBreastfeeding(event) ? "minutes" : "ml"
}

function baseSeed(addType: AddType): FormSeed {
  const i18n = getI18n()
  return {
    addType,
    breastMilkUnit: "ml",
    amount: defaultAmountFor(addType),
    durationMinutes: 20,
    sleepMinutes: 90,
    cryingMinutes: 10,
    solidFoodName: i18n.presets.solidFood[0] ?? "",
    medicineName: "",
    medicineDose: "",
    temperature: 37,
    temperatureSite: "axillary",
    vaccineName: "",
    vaccineDose: i18n.presets.vaccineDose(1),
    milestoneName: i18n.presets.milestone[0] ?? "",
    spitLevel: "small",
    supplementName: "AD",
    note: "",
  }
}

/** 只有「上次设置」可用时（一条记录都没有）的兜底。 */
export function seedFromDraft(draft: AddDraft, preferredType?: AddType): FormSeed {
  const addType = preferredType ?? (isAddType(draft.addType) ? draft.addType : "breast_milk")
  const seed = baseSeed(addType)
  return {
    ...seed,
    breastMilkUnit: draft.breastMilkUnit,
    amount: draft.amounts[addType] ?? seed.amount,
    durationMinutes: draft.durationMinutes,
    supplementName: draft.supplementName,
  }
}

/**
 * 一条记录 → 表单初值。编辑时原样回填；新建时用同类型的最近一条。
 * 备注不参与回填：它是两个人各自的一次性说明，复制到下一条容易记错。
 */
export function seedFromEvent(event: FeedEvent, draft?: AddDraft, editing = true): FormSeed {
  const addType = addTypeOfEvent(event)
  const unit = unitOfEvent(event)
  const seed = draft ? seedFromDraft(draft, addType) : baseSeed(addType)
  const syntheticNote = (event.type === "urination" || event.type === "bowel_movement") && event.note === typeLabel(event.type)
  const note = syntheticNote || legacySpitLevel(event) ? "" : event.note ?? ""
  return {
    ...seed,
    addType,
    breastMilkUnit: unit,
    amount: event.amount ?? event.amountMl ?? seed.amount,
    durationMinutes: unit === "minutes" ? (event.durationMinutes ?? seed.durationMinutes) : seed.durationMinutes,
    sleepMinutes: addType === "sleep" ? (event.durationMinutes ?? seed.sleepMinutes) : seed.sleepMinutes,
    cryingMinutes: addType === "crying" ? (event.durationMinutes ?? seed.cryingMinutes) : seed.cryingMinutes,
    solidFoodName: addType === "solid_food" ? event.name ?? (editing ? "" : seed.solidFoodName) : seed.solidFoodName,
    medicineName: addType === "medicine" ? (event.name ?? "") : seed.medicineName,
    medicineDose: addType === "medicine" ? (event.dose ?? "") : seed.medicineDose,
    temperature: addType === "temperature" ? event.temperature ?? (editing ? null : seed.temperature) : seed.temperature,
    temperatureSite: addType === "temperature" ? event.temperatureSite ?? (editing ? null : seed.temperatureSite) : seed.temperatureSite,
    vaccineName: addType === "vaccine" ? (event.name ?? "") : seed.vaccineName,
    vaccineDose: addType === "vaccine" ? event.dose ?? (editing ? "" : seed.vaccineDose) : seed.vaccineDose,
    milestoneName: addType === "milestone" ? event.name ?? (editing ? "" : seed.milestoneName) : seed.milestoneName,
    spitLevel: addType === "spit_up" ? spitLevelOf(event) ?? null : seed.spitLevel,
    supplementName: addType === "supplement" ? event.name ?? (editing ? "" : seed.supplementName) : seed.supplementName,
    note,
  }
}

/** 按「日期 + 当天时间」比较，null 时间当作当天最后。 */
function isLater(date: string, time: string | null | undefined, bestDate: string, bestTime: string | null | undefined) {
  if (date !== bestDate) return date > bestDate
  return timeMinutes(time) >= timeMinutes(bestTime)
}

/** 同表单类型的最近一条记录（亲喂与瓶喂母乳算同一类）。不依赖数组顺序。 */
export function latestEventOfType(data: FeedingData, type: AddType): FeedEvent | undefined {
  let best: FeedEvent | undefined
  let bestDate = ""
  for (const day of data.dailyRecords) {
    for (const event of day.events ?? []) {
      if (addTypeOfEvent(event) !== type) continue
      if (!best || isLater(day.date, event.time, bestDate, best.time)) {
        best = event
        bestDate = day.date
      }
    }
  }
  return best
}

/** 全局最近的一条记录。 */
export function latestEvent(data: FeedingData): FeedEvent | undefined {
  let best: FeedEvent | undefined
  let bestDate = ""
  for (const day of data.dailyRecords) {
    for (const event of day.events ?? []) {
      if (!best || isLater(day.date, event.time, bestDate, best.time)) {
        best = event
        bestDate = day.date
      }
    }
  }
  return best
}

/** 新建表单初值：类型沿用上一条记录（深链指定时优先），数值取该类型最近一条。 */
export function seedForNewRecord(data: FeedingData, draft: AddDraft, preferredType?: AddType): FormSeed {
  const last = latestEvent(data)
  const addType = preferredType
    ?? (last ? addTypeOfEvent(last) : (isAddType(draft.addType) ? draft.addType : "breast_milk"))
  const seed = seedForType(data, draft, addType)
  return { ...seed, note: "" }
}

/** 切换表单类型时，用该类型最近一条记录回填。 */
export function seedForType(data: FeedingData, draft: AddDraft, type: AddType): FormSeed {
  const source = latestEventOfType(data, type)
  const seed = source ? seedFromEvent(source, draft, false) : seedFromDraft(draft, type)
  return { ...seed, addType: type, note: "" }
}

