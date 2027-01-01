import { createContext, gradient, useContext, useMemo, useState, type Color } from "scripting"
import { icons, type IconArtwork } from "./thumbnails"
import { iconColor, type RegistryEntry } from "./registry"
import { parseIconColor } from "./theme"

const samples = new WeakMap<UIImage, string | null>()

// Prefer the artwork over a white or transparent canvas. Reuse the icon's existing thumbnail.
export function artworkColor(image: UIImage): string | null {
  const hit = samples.get(image)
  if (hit !== undefined) return hit
  let result: string | null = null
  try {
    const swatches = image
      .dominantColors(6)
      .filter(({ color, fraction }) => color.alpha >= 0.5 && fraction >= 0.025)
    const tint = swatches.find(
      ({ color: { red, green, blue } }) => Math.max(red, green, blue) - Math.min(red, green, blue) >= 0.12,
    )
    result = (tint ?? swatches[0])?.color.hex ?? null
  } catch {
    // Older hosts can still render the declared script color.
  }
  samples.set(image, result)
  return result
}

type RGB = [number, number, number]
function blend(a: RGB, b: RGB, amount: number): RGB {
  const channel = (i: number) => Math.round(a[i] + (b[i] - a[i]) * amount)
  return [channel(0), channel(1), channel(2)]
}

function luminance(rgb: RGB) {
  const [r, g, b] = rgb.map((v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return r * 0.2126 + g * 0.7152 + b * 0.0722
}

function color(rgb: RGB): Color {
  return ("#" + rgb.map((value) => value.toString(16).padStart(2, "0")).join("")) as Color
}

function wash(top: RGB, base: Color) {
  return gradient("linear", { colors: [color(top), base, base], startPoint: "top", endPoint: "bottom" })
}

export function detailTheme(raw: string) {
  const rgb = parseIconColor(raw)
  const light: RGB = [248, 249, 251],
    dark: RGB = [18, 19, 24]
  // Keep dark text readable over the pale wash and light text readable over tinted panels.
  let ink = rgb,
    bright = rgb
  for (let i = 1; i <= 20 && luminance(ink) > 0.104; i++) ink = blend(rgb, [0, 0, 0], i / 20)
  for (let i = 1; i <= 20 && luminance(bright) < 0.48; i++) bright = blend(rgb, [255, 255, 255], i / 20)
  const button = color(blend(ink, bright, 0.11))
  return {
    accent: { light: color(ink), dark: color(bright) },
    selected: { light: color(blend(light, ink, 0.1)), dark: color(blend(dark, bright, 0.16)) },
    wash: {
      light: wash(blend(light, rgb, 0.19), color(light)),
      dark: wash(blend(dark, blend(rgb, bright, 0.36), 0.24), color(dark)),
    },
    cover: gradient("linear", {
      colors: [color(blend(ink, dark, 0.44)), color(ink), button],
      startPoint: "leading",
      endPoint: "trailing",
    }),
    button,
  }
}

export type DetailTheme = ReturnType<typeof detailTheme>
export const DetailColors = createContext<DetailTheme>()
export function useDetailColors() {
  return useContext(DetailColors)
}

export function useIconTheme(entry: RegistryEntry) {
  const url = entry.icon?.image
  const [loaded, onArtwork] = useState<IconArtwork | null>(null)
  const image = url ? (loaded?.url === url ? loaded.image : icons.get(url)) : null
  const base = (image && artworkColor(image)) || iconColor(entry)
  const colors = useMemo(() => detailTheme(base), [base])
  return { colors, onArtwork }
}
