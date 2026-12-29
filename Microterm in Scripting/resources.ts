import {current, scoped} from './generation'
import { t } from './i18n'

export type Resources = { nativeGiB: number, ramMiB: number }
export const RAM_OPTIONS = [0, 320, 384, 512, 1024, 1536, 2048, 2560, 3072] as const
const baseKey = 'microterm.resources.v1'

// Keep the native size in the same write when switching back to OPFS.
type Settings = Resources & { retainedGiB?: number }

export function validNativeSize(n: number): boolean {
  return Number.isInteger(n) && n >= 8 && n <= 128
}

function valid(v: Settings): boolean {
  return !!v && typeof v === 'object' && !Array.isArray(v) &&
    (v.nativeGiB === 0 || validNativeSize(v.nativeGiB)) &&
    RAM_OPTIONS.some(n => n === v.ramMiB) &&
    (v.retainedGiB === undefined || (v.nativeGiB === 0 && validNativeSize(v.retainedGiB))) &&
    Object.keys(v).every(k => k === 'nativeGiB' || k === 'ramMiB' || k === 'retainedGiB')
}

export function resourceSettings(): Settings {
  try {
    const value = Storage.get<Settings>(scoped(baseKey))
    if (!current() && value === null && Storage.contains(scoped(baseKey)) === false) {
      const path=FileManager.appGroupDocumentsDirectory+"/microterm-local/device.json"
      const device=FileManager.existsSync(path)?JSON.parse(FileManager.readAsStringSync(path)):{}
      const nativeGiB=device.nativeGiB??0
      if(nativeGiB!==0&&!validNativeSize(nativeGiB))throw Error("Invalid device volume")
      return {nativeGiB,ramMiB:0}
    }
    if (value && valid(value)) return value
  } catch { /* Never choose a different disk on a read error. */ }
  throw new Error(t('resourceReadError'))
}

// Boot contract: no preference is the only implicit default. Let errors abort boot.
export function resources(): Resources {
  const { nativeGiB, ramMiB } = resourceSettings()
  return { nativeGiB, ramMiB }
}

function same(a: Settings, b: Settings): boolean {
  return a.nativeGiB === b.nativeGiB && a.ramMiB === b.ramMiB && a.retainedGiB === b.retainedGiB
}

export function nativeFloor(s: Settings, liveGiB: number): number {
  return Math.max(s.nativeGiB, s.retainedGiB ?? 0, liveGiB)
}

export function saveResources(before: Settings, next: Resources, liveGiB: number): void {
  // A dialog may have been open while another instance changed the preference.
  if (!same(resourceSettings(), before)) throw new Error(t('resourceChanged'))
  const floor = nativeFloor(before, liveGiB)
  const value: Settings = { nativeGiB: next.nativeGiB, ramMiB: next.ramMiB }
  if (value.nativeGiB === 0 && floor > 0) value.retainedGiB = floor
  if (!valid(value)) throw new Error(t('resourceSaveError'))
  if (value.nativeGiB && value.nativeGiB < floor) throw new Error(t('nativeMinimum', { size: floor }))
  try {
    if (Storage.set(scoped(baseKey), value) && Storage.contains(scoped(baseKey))) {
      const saved = Storage.get<Settings>(scoped(baseKey))
      if (saved && valid(saved) && same(saved, value)) return
    }
  } catch { /* Includes unreadable or missing read-back. */ }
  throw new Error(t('resourceSaveError'))
}
