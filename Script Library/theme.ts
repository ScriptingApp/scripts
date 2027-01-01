import {
  Device,
  gradient,
  type Color,
  type CommonViewProps,
  type DynamicShapeStyle,
  type Shape,
  type ShapeStyle,
} from "scripting"

const systemMajorVersion = Number.parseInt(String(Device.systemVersion ?? "").split(".")[0] || "0", 10)

export const supportsLiquidGlass = systemMajorVersion >= 26 && typeof UIGlass !== "undefined"

export const primaryButtonStyle: "glassProminent" | "borderedProminent" = supportsLiquidGlass
  ? "glassProminent"
  : "borderedProminent"
const CARD_BACKGROUND: DynamicShapeStyle = {
  light: "#FFFFFF",
  dark: "#20212D",
}

export const PAGE_BACKGROUND: DynamicShapeStyle = {
  light: "#F6F7FC",
  dark: "#11121A",
}

const ICON_COLOR_RGB: Record<string, [number, number, number]> = {
  blue: [0, 122, 255],
  cyan: [50, 173, 230],
  gray: [142, 142, 147],
  green: [52, 199, 89],
  indigo: [88, 86, 214],
  mint: [0, 199, 190],
  orange: [255, 149, 0],
  pink: [255, 45, 85],
  purple: [175, 82, 222],
  red: [255, 59, 48],
  teal: [48, 176, 199],
  yellow: [255, 204, 0],
  systemBlue: [10, 132, 255],
  systemIndigo: [88, 86, 214],
  systemPurple: [175, 82, 222],
  systemPink: [255, 45, 85],
  systemRed: [255, 59, 48],
  systemOrange: [255, 149, 0],
  systemYellow: [255, 204, 0],
  systemGreen: [52, 199, 89],
  systemTeal: [48, 176, 199],
  systemMint: [0, 199, 190],
  systemCyan: [50, 173, 230],
  systemGray: [142, 142, 147],
}

const MAX_GRADIENT_CACHE_SIZE = 256

export function parseIconColor(value: string): [number, number, number] {
  const normalized = value.trim().toLowerCase()
  const namedKey = Object.keys(ICON_COLOR_RGB).find((key) => key.toLowerCase() === normalized)
  const named = namedKey ? ICON_COLOR_RGB[namedKey] : undefined
  if (named) return named
  const hex = normalized.replace(/^#/, "")
  if (/^[0-9a-f]{3}$/i.test(hex)) {
    return [
      Number.parseInt(hex[0] + hex[0], 16),
      Number.parseInt(hex[1] + hex[1], 16),
      Number.parseInt(hex[2] + hex[2], 16),
    ]
  }
  if (/^[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(hex)) {
    return [
      Number.parseInt(hex.slice(0, 2), 16),
      Number.parseInt(hex.slice(2, 4), 16),
      Number.parseInt(hex.slice(4, 6), 16),
    ]
  }
  const rgb = normalized.match(/^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)/)
  if (rgb && rgb.slice(1).every((c) => Number.isFinite(Number(c)))) {
    return [
      Math.max(0, Math.min(255, Math.round(Number(rgb[1])))),
      Math.max(0, Math.min(255, Math.round(Number(rgb[2])))),
      Math.max(0, Math.min(255, Math.round(Number(rgb[3])))),
    ]
  }
  return ICON_COLOR_RGB.systemIndigo
}

export function roundedShape(cornerRadius: number): Shape {
  return { type: "rect", cornerRadius, style: "continuous" }
}

export function glassSurface(cornerRadius: number, interactive = false): CommonViewProps {
  const shape = roundedShape(cornerRadius)
  if (supportsLiquidGlass) {
    return { glassEffect: { glass: UIGlass.regular().interactive(interactive), shape } }
  }
  return { background: { style: CARD_BACKGROUND, shape } }
}

export const accent = { light: "#5748E6", dark: "#ADA6FF" } as const
export const selected = { light: "#EBE9FF", dark: "#34305B" } as const
export const warning = { light: "#9A4A00", dark: "#FFC373" } as const
export const warm = { light: "#FFF3DE", dark: "#392B22" } as const
export const pageWash = {
  light: gradient("linear", {
    colors: ["#E2E8FF", "#F6F7FC", "#F6F7FC"],
    startPoint: "top",
    endPoint: "bottom",
  }),
  dark: gradient("linear", {
    colors: ["#282B4B", "#11121A", "#11121A"],
    startPoint: "top",
    endPoint: "bottom",
  }),
}
export const full = { maxWidth: "infinity", alignment: "leading" } as const
export function panel(radius = 20) {
  return { style: CARD_BACKGROUND, shape: roundedShape(radius) }
}
const palettes = new Map<
  string,
  { tile: Color; cover: ShapeStyle; row: DynamicShapeStyle; dark: Color; foreground: Color }
>()
export function palette(raw: string) {
  const key = raw.trim().toLowerCase()
  const hit = palettes.get(key)
  if (hit) return hit
  const rgb = parseIconColor(key)
  const value = (factor: number, base: number[]) => {
    const c = rgb.map((v, i) => Math.round(v * (1 - factor) + base[i] * factor))
    return ("rgba(" + c.join(",") + ",1)") as Color
  }
  const luminance = (rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722) / 255
  const dark = value(Math.max(0.53, luminance * 0.74), [16, 18, 51])
  const cover = gradient("linear", {
    colors: [dark, value(Math.max(0.38, luminance * 0.61), [17, 20, 46]), value(0.22, [240, 242, 255])],
    startPoint: "leading",
    endPoint: "trailing",
  })
  // Use the original script tint stops. Fade just the background, never the row's text or icon.
  const strength = Device.isMac ? 0.78 : 1
  function rowTint(alphas: [number, number, number]) {
    return gradient("linear", {
      stops: alphas.map((alpha, i) => ({
        color: ("rgba(" + rgb.join(",") + "," + alpha * strength + ")") as Color,
        location: [0, 0.55, 1][i],
      })),
      startPoint: "topLeading",
      endPoint: "bottomTrailing",
    })
  }
  const result = {
    tile: value(0, rgb),
    cover,
    row: {
      light: rowTint([0.24, 0.12, 0.05]),
      dark: rowTint([0.32, 0.16, 0.08]),
    },
    dark,
    foreground: (luminance > 0.79 ? "#16172D" : "white") as Color,
  }
  if (palettes.size >= MAX_GRADIENT_CACHE_SIZE) palettes.clear()
  palettes.set(key, result)
  return result
}
