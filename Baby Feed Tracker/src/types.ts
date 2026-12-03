export type FeedType =
  // 喂养
  | "breast_milk"
  | "direct_breastfeeding"
  | "formula"
  | "solid_food"
  | "water"
  // 护理
  | "sleep"
  | "urination"
  | "bowel_movement"
  | "spit_up"
  | "crying"
  // 健康
  | "medicine"
  | "supplement"
  | "temperature"
  | "vaccine"
  | "milestone"

/** 通用计量单位：奶/水用 ml，辅食/体重用 g，次数用 piece。 */
export type AmountUnit = "ml" | "g" | "piece"

export type TemperatureSite = "axillary" | "ear" | "forehead"
export type SpitLevel = "small" | "medium" | "projectile"

export type FeedEvent = {
  /** 记录唯一 ID：删除/编辑按它定位，不再依赖数组下标。旧数据在读取时会补上。 */
  id?: string
  time: string | null
  type: FeedType
  /** 通用数量，配合 unit 使用 */
  amount?: number
  unit?: AmountUnit
  /** 旧数据兼容：奶量 ml */
  amountMl?: number
  durationMinutes?: number
  /** 补充剂 / 辅食 / 用药 / 疫苗名称 */
  name?: string
  /** 用药剂量、疫苗剂次等自由文本 */
  dose?: string
  /** 体温 ℃ */
  temperature?: number
  temperatureSite?: TemperatureSite
  /** null explicitly means no level; absence reads old localized notes. */
  spitLevel?: SpitLevel | null
  /** 夜间记录标记 */
  isNight?: boolean
  /** 识别不确定（来自拍照识别） */
  uncertain?: boolean
  note?: string
}

export type LengthMeasurement = {
  date: string
  lengthCm: number
  note?: string
}

export type WeightMeasurement = {
  date: string
  weightKg?: number
  weightGrams?: number
  weightJin?: number
  note?: string
}

export type HeadMeasurement = {
  date: string
  headCm: number
  note?: string
}

export type BabyInfo = {
  birthDate: string
  birthLengthCm: number
  birthWeightJin: number
  birthWeightKg: number
  birthWeightGrams: number
  currentLengthCm: number
  currentLengthMeasuredAt: string
  currentWeightKg: number
  currentWeightGrams: number
  currentWeightMeasuredAt: string
  currentHeadCm: number
  currentHeadMeasuredAt: string
  lengthMeasurements?: LengthMeasurement[]
  weightMeasurements?: WeightMeasurement[]
  headMeasurements?: HeadMeasurement[]
}

export type DayRecord = {
  date: string
  babyAgeDays: number
  sourceImage?: string | null
  events: FeedEvent[]
  note?: string
}

export type FeedingData = {
  baby: BabyInfo
  metadata: {
    recordStartDate: string
    recordEndDate: string
    createdAt?: string
    updatedAt?: string
    sourceDirectory?: string
    sourceImages?: string[]
    notes?: string[]
  }
  dailyRecords: DayRecord[]
}

import { getI18n } from "./i18n"

const i18n = getI18n()

export const feedTypeOptions: Array<{ value: FeedType; label: string }> = [
  { value: "breast_milk", label: i18n.types.breast_milk },
  { value: "direct_breastfeeding", label: i18n.types.direct_breastfeeding },
  { value: "formula", label: i18n.types.formula },
  { value: "solid_food", label: i18n.types.solid_food },
  { value: "water", label: i18n.types.water },
  { value: "sleep", label: i18n.types.sleep },
  { value: "urination", label: i18n.types.urination },
  { value: "bowel_movement", label: i18n.types.bowel_movement },
  { value: "spit_up", label: i18n.types.spit_up },
  { value: "crying", label: i18n.types.crying },
  { value: "medicine", label: i18n.types.medicine },
  { value: "supplement", label: i18n.types.supplement },
  { value: "temperature", label: i18n.types.temperature },
  { value: "vaccine", label: i18n.types.vaccine },
  { value: "milestone", label: i18n.types.milestone },
]
