/**
 * Pure helpers that turn script.json visual fields into values the panel can render.
 */

const ICON_PATTERN = /^[a-z0-9][a-z0-9.]*$/
const HEX_PATTERN = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const RGBA_PATTERN = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/i
const HSLA_PATTERN = /^hsla?\(\s*([0-9.]+)(?:deg)?\s*,\s*([0-9.]+)%\s*,\s*([0-9.]+)%(?:\s*,\s*([0-9.]+))?\s*\)$/i
const KEYWORD_PATTERN = /^[a-zA-Z]+$/

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function formatNumber(value: number): string {
  return String(Math.round(value * 1000) / 1000)
}

export function normalizeScriptIcon(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  const icon = value.trim()
  if (!icon || icon.length > 80 || !ICON_PATTERN.test(icon)) return undefined
  return icon
}

export function normalizeScriptColor(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  const color = value.trim()
  if (!color) return undefined
  const hexMatch = color.match(HEX_PATTERN)
  if (hexMatch) {
    let hex = hexMatch[1]
    if (hex.length === 3 || hex.length === 4) {
      hex = hex.split("").map(char => char + char).join("")
    }
    if (hex.length === 6) return `#${hex}`.toUpperCase()
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    const alpha = parseInt(hex.slice(6, 8), 16) / 255
    if (alpha >= 0.999) return `#${hex.slice(0, 6)}`.toUpperCase()
    return `rgba(${r},${g},${b},${formatNumber(alpha)})`
  }
  const rgbaMatch = color.match(RGBA_PATTERN)
  if (rgbaMatch) {
    const r = Math.round(clamp(Number(rgbaMatch[1]), 0, 255))
    const g = Math.round(clamp(Number(rgbaMatch[2]), 0, 255))
    const b = Math.round(clamp(Number(rgbaMatch[3]), 0, 255))
    const alpha = rgbaMatch[4] === undefined ? 1 : clamp(Number(rgbaMatch[4]), 0, 1)
    if (![r, g, b, alpha].every(Number.isFinite)) return undefined
    return `rgba(${r},${g},${b},${formatNumber(alpha)})`
  }
  const hslaMatch = color.match(HSLA_PATTERN)
  if (hslaMatch) {
    const h = Math.round(clamp(Number(hslaMatch[1]), 0, 360))
    const s = Math.round(clamp(Number(hslaMatch[2]), 0, 100))
    const l = Math.round(clamp(Number(hslaMatch[3]), 0, 100))
    const alpha = hslaMatch[4] === undefined ? 1 : clamp(Number(hslaMatch[4]), 0, 1)
    if (![h, s, l, alpha].every(Number.isFinite)) return undefined
    return `hsla(${h},${s}%,${l}%,${formatNumber(alpha)})`
  }
  if (KEYWORD_PATTERN.test(color)) return color
  return undefined
}

function colorChannels(color: string): [number, number, number] | null {
  const hexMatch = color.match(/^#([0-9a-f]{6})$/i)
  if (hexMatch) {
    const hex = hexMatch[1]
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ]
  }
  const rgbaMatch = color.match(/^rgba\((\d+),(\d+),(\d+),([0-9.]+)\)$/i)
  if (rgbaMatch) {
    return [Number(rgbaMatch[1]), Number(rgbaMatch[2]), Number(rgbaMatch[3])]
  }
  return null
}

/** True when white text or symbols would read poorly on top of this color. */
export function isLightColor(color: string | undefined): boolean {
  if (!color) return false
  if (color === "white" || color === "yellow" || color === "systemYellow") return true
  const channels = colorChannels(color)
  if (!channels) return false
  const [r, g, b] = channels
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return luminance > 0.68
}
