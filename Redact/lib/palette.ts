import { gradient, type Color, type DynamicShapeStyle } from "scripting"

export interface AmbientPalette {
  /** Subtle two-stop surface gradient adapted for Light & Dark mode. */
  dockGradient: DynamicShapeStyle
  /** Soft Liquid Glass tint color for iOS 26+. */
  glassTint: Color
  /** Hairline border accent matching the extracted hue. */
  borderTint: DynamicShapeStyle
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return [0, 0, l]
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
  else if (max === gn) h = ((bn - rn) / d + 2) / 6
  else h = ((rn - gn) / d + 4) / 6
  return [h * 360, s, l]
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360
  if (s === 0) {
    const v = Math.round(l * 255)
    return [v, v, v]
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t
    if (tt < 0) tt += 1
    if (tt > 1) tt -= 1
    if (tt < 1 / 6) return p + (q - p) * 6 * tt
    if (tt < 1 / 2) return q
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
    return p
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [
    Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hn) * 255),
    Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  ]
}

export const DEFAULT_AMBIENT: AmbientPalette = buildFromHues(242, 208, 0.58)

function buildFromHues(h1: number, h2: number, sat: number): AmbientPalette {
  const s = Math.max(0.28, Math.min(0.72, sat))
  const [lr1, lg1, lb1] = hslToRgb(h1, s, 0.56)
  const [lr2, lg2, lb2] = hslToRgb(h2, s * 0.9, 0.52)
  const [dr1, dg1, db1] = hslToRgb(h1, s, 0.48)
  const [dr2, dg2, db2] = hslToRgb(h2, s * 0.9, 0.42)

  return {
    dockGradient: {
      light: gradient("linear", {
        colors: [
          `rgba(${lr1}, ${lg1}, ${lb1}, 0.24)` as Color,
          `rgba(${lr2}, ${lg2}, ${lb2}, 0.14)` as Color,
          "rgba(255, 255, 255, 0.55)",
        ],
        startPoint: "topLeading",
        endPoint: "bottomTrailing",
      }),
      dark: gradient("linear", {
        colors: [
          `rgba(${dr1}, ${dg1}, ${db1}, 0.34)` as Color,
          `rgba(${dr2}, ${dg2}, ${db2}, 0.20)` as Color,
          "rgba(24, 24, 30, 0.62)",
        ],
        startPoint: "topLeading",
        endPoint: "bottomTrailing",
      }),
    },
    glassTint: `rgba(${lr1}, ${lg1}, ${lb1}, 0.18)` as Color,
    borderTint: {
      light: `rgba(${lr1}, ${lg1}, ${lb1}, 0.30)` as Color,
      dark: `rgba(${dr1}, ${dg1}, ${db1}, 0.42)` as Color,
    },
  }
}

/**
 * Downsamples the image to a 24×24 thumbnail (< 0.5 ms) and extracts its dominant
 * chromatic accent hues to build a readable Light/Dark ambient gradient for the dock.
 */
export function extractAmbientPalette(image: UIImage): AmbientPalette {
  try {
    const thumb = image.renderedIn({ width: 24, height: 24 }) ?? image
    const pixels = thumb.getPixelData()
    if (pixels == null) return DEFAULT_AMBIENT
    const bytes = pixels.data.toUint8Array()
    if (bytes == null || bytes.length < 16) return DEFAULT_AMBIENT

    const BINS = 12
    const weights = new Float64Array(BINS)
    const hueSum = new Float64Array(BINS)
    const satSum = new Float64Array(BINS)
    let totalChromaWeight = 0

    const step = Math.max(4, Math.floor(bytes.length / (576 * 4)) * 4)
    for (let i = 0; i + 3 < bytes.length; i += step) {
      const a = bytes[i + 3]
      if (a < 128) continue
      const [h, s, l] = rgbToHsl(bytes[i], bytes[i + 1], bytes[i + 2])
      // Ignore near-pure white / near-pure black paper backgrounds when picking accent hue
      if (s < 0.08 || l < 0.08 || l > 0.94) continue
      const midLumBoost = 1 - Math.abs(l - 0.5) * 1.1
      const w = (0.2 + s * 1.8) * Math.max(0.25, midLumBoost)
      const bin = Math.min(BINS - 1, Math.floor(h / (360 / BINS)))
      weights[bin] += w
      hueSum[bin] += h * w
      satSum[bin] += s * w
      totalChromaWeight += w
    }

    if (totalChromaWeight < 1.2) {
      // Mostly grayscale screenshot: return a subtle cool slate-indigo ambient
      return buildFromHues(235, 210, 0.32)
    }

    let bestBin = 0
    for (let b = 1; b < BINS; b++) {
      if (weights[b] > weights[bestBin]) bestBin = b
    }

    let secondBin = -1
    for (let b = 0; b < BINS; b++) {
      const dist = Math.min(Math.abs(b - bestBin), BINS - Math.abs(b - bestBin))
      if (dist < 2) continue
      if (secondBin < 0 || weights[b] > weights[secondBin]) secondBin = b
    }

    const h1 = hueSum[bestBin] / weights[bestBin]
    const s1 = satSum[bestBin] / weights[bestBin]
    const h2 =
      secondBin >= 0 && weights[secondBin] > weights[bestBin] * 0.22
        ? hueSum[secondBin] / weights[secondBin]
        : (h1 + 32) % 360

    return buildFromHues(h1, h2, Math.max(0.38, Math.min(0.68, s1 * 1.15)))
  } catch (e) {
    console.warn("extractAmbientPalette failed", e)
    return DEFAULT_AMBIENT
  }
}
