import type { BabyInfo, WeightMeasurement } from "./types"

export const growthKinds = ["length", "weight", "head"] as const
export type GrowthKind = typeof growthKinds[number]
type GrowthInput = { date: string; value: number; note?: string }
export type GrowthRow = { index: number; date: string; value?: number; note?: string }

function positive(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
}

export function growthValue(value: string): number | undefined {
  const number = Number(value.trim())
  return positive(number) ? number : undefined
}

function weightKg(item: WeightMeasurement): number | undefined {
  if (positive(item.weightKg)) return item.weightKg
  if (positive(item.weightGrams)) return item.weightGrams / 1000
  if (positive(item.weightJin)) return item.weightJin / 2
}

export function growthRows(baby: BabyInfo, kind: GrowthKind): GrowthRow[] {
  switch (kind) {
    case "length": return (baby.lengthMeasurements ?? []).map((item, index) => ({ index, date: item.date, value: item.lengthCm, note: item.note }))
    case "weight": return (baby.weightMeasurements ?? []).map((item, index) => ({ index, date: item.date, value: weightKg(item), note: item.note }))
    case "head": return (baby.headMeasurements ?? []).map((item, index) => ({ index, date: item.date, value: item.headCm, note: item.note }))
  }
}

function validDate(date: string) {
  const stamp = new Date(`${date}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(stamp.getTime()) && stamp.toISOString().slice(0, 10) === date
}

function derive(baby: BabyInfo): BabyInfo {
  function latest(kind: GrowthKind) {
    let best: GrowthRow | undefined
    for (const row of growthRows(baby, kind)) {
      if (positive(row.value) && validDate(row.date) && (!best || row.date >= best.date)) best = row
    }
    return best
  }
  const length = latest("length"), weight = latest("weight"), head = latest("head")
  const kg = weight?.value ?? 0
  return {
    ...baby,
    currentLengthCm: length?.value ?? 0,
    currentLengthMeasuredAt: length?.date ?? "",
    currentWeightKg: kg,
    currentWeightGrams: Math.round(kg * 1000),
    currentWeightMeasuredAt: weight?.date ?? "",
    currentHeadCm: head?.value ?? 0,
    currentHeadMeasuredAt: head?.date ?? "",
  }
}

/** A dated legacy current-only value is recoverable as a history row. */
export function normalizeGrowth(baby: BabyInfo): BabyInfo {
  const next = { ...baby }
  if (!next.lengthMeasurements?.length && positive(next.currentLengthCm) && validDate(next.currentLengthMeasuredAt)) {
    next.lengthMeasurements = [{ date: next.currentLengthMeasuredAt, lengthCm: next.currentLengthCm }]
  }
  if (!next.weightMeasurements?.length && validDate(next.currentWeightMeasuredAt)) {
    const kg = weightKg({ date: next.currentWeightMeasuredAt, weightKg: next.currentWeightKg, weightGrams: next.currentWeightGrams })
    if (kg != null) next.weightMeasurements = [{ date: next.currentWeightMeasuredAt, weightKg: kg, weightGrams: Math.round(kg * 1000) }]
  }
  if (!next.headMeasurements?.length && positive(next.currentHeadCm) && validDate(next.currentHeadMeasuredAt)) {
    next.headMeasurements = [{ date: next.currentHeadMeasuredAt, headCm: next.currentHeadCm }]
  }
  return derive(next)
}

/** Undefined index appends; null input removes the specified row. */
export function changeGrowth(baby: BabyInfo, kind: GrowthKind, index: number | undefined, input: GrowthInput | null): BabyInfo {
  if (input && (!positive(input.value) || !validDate(input.date))) return baby
  const next = { ...baby }
  function update<T extends { date: string; note?: string }>(rows: T[] | undefined, updateValue: (old: T | undefined, value: number) => Omit<T, "date" | "note">): T[] | undefined {
    const copy = [...(rows ?? [])]
    if (index != null && (!Number.isInteger(index) || !copy[index])) return undefined
    if (!input) {
      if (index == null) return undefined
      copy.splice(index, 1)
      return copy
    }
    const old = index == null ? undefined : copy[index]
    const record = { ...old, ...updateValue(old, input.value), date: input.date } as T
    if (input.note) record.note = input.note
    else delete record.note
    if (index == null) copy.push(record)
    else copy[index] = record
    return copy
  }
  switch (kind) {
    case "length": {
      const rows = update(next.lengthMeasurements, (_, value) => ({ lengthCm: value }))
      if (!rows) return baby
      next.lengthMeasurements = rows
      break
    }
    case "weight": {
      const rows = update(next.weightMeasurements, (old, value) => old && weightKg(old) === value ? {} : {
        weightKg: value, weightGrams: Math.round(value * 1000), ...(old?.weightJin != null ? { weightJin: value * 2 } : {}),
      })
      if (!rows) return baby
      next.weightMeasurements = rows
      break
    }
    case "head": {
      const rows = update(next.headMeasurements, (_, value) => ({ headCm: value }))
      if (!rows) return baby
      next.headMeasurements = rows
      break
    }
  }
  return derive(next)
}
