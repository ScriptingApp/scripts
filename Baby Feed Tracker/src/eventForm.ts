import type { FormSeed } from "./formSeed"
import { legacySpitLevel } from "./spitUp"
import { getI18n } from "./i18n"
import type { FeedEvent, FeedType } from "./types"

export function eventFields(form: FormSeed, editing = false): Omit<FeedEvent, "id" | "time"> {
  const type = (form.addType === "breast_milk" && form.breastMilkUnit === "minutes"
    ? "direct_breastfeeding" : form.addType) as FeedType
  const fields: Omit<FeedEvent, "id" | "time"> = { type }
  const i18n = getI18n()
  const note = form.note.trim()
  if (note) fields.note = note
  const name = (value: string, fallback: string) => value.trim() || (editing ? undefined : fallback)
  switch (type) {
    case "formula": case "breast_milk": case "water":
      fields.amount = form.amount
      fields.unit = "ml"
      break
    case "direct_breastfeeding": fields.durationMinutes = form.durationMinutes; break
    case "solid_food":
      fields.name = name(form.solidFoodName, i18n.types.solid_food)
      fields.amount = form.amount
      fields.unit = "g"
      break
    case "sleep": fields.durationMinutes = form.sleepMinutes; break
    case "crying": fields.durationMinutes = form.cryingMinutes; break
    case "spit_up": fields.spitLevel = form.spitLevel; break
    case "medicine":
      fields.name = name(form.medicineName, i18n.types.medicine)
      fields.dose = form.medicineDose.trim() || undefined
      break
    case "supplement": fields.name = name(form.supplementName, "AD"); break
    case "temperature":
      if (form.temperature != null) fields.temperature = Math.round(form.temperature * 10) / 10
      if (form.temperatureSite != null) fields.temperatureSite = form.temperatureSite
      break
    case "vaccine":
      fields.name = name(form.vaccineName, i18n.types.vaccine)
      fields.dose = form.vaccineDose.trim() || undefined
      break
    case "milestone": fields.name = name(form.milestoneName, i18n.types.milestone); break
    default: break
  }
  // The CloudSharedData payload must not contain explicit undefined values.
  for (const key of ["name", "dose"] as const) if (fields[key] === undefined) delete fields[key]
  return fields
}

const editableKeys = ["amount", "durationMinutes", "name", "dose", "temperature", "temperatureSite", "spitLevel", "note"] as const

/** Compare the visible form with its initial projection, not with raw historical values. */
export function editEventFields(original: FeedEvent, initial: FormSeed, current: FormSeed, time: string | null): FeedEvent {
  const before = eventFields(initial, true)
  const after = eventFields(current, true)
  const next = { ...original }
  function assign<K extends keyof FeedEvent>(key: K, value: FeedEvent[K]) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  let changed = time !== original.time
  if (changed) next.time = time
  if (before.type !== after.type) {
    for (const key of [...editableKeys, "amountMl", "unit"] as const) delete next[key]
    Object.assign(next, after)
    return next
  }
  for (const key of editableKeys) {
    if (Object.is(before[key], after[key])) continue
    assign(key, after[key])
    changed = true
    if (key === "amount") {
      delete next.amountMl
      next.unit = original.unit ?? after.unit
    }
  }
  if (after.type === "spit_up" && before.note !== after.note) {
    assign("spitLevel", after.spitLevel)
  }
  if (legacySpitLevel(original) && before.spitLevel !== after.spitLevel) {
    assign("note", after.note)
  }
  return changed ? next : original
}
