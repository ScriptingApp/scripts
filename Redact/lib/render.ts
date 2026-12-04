import type { Finding, MaskStyle, PixelRect } from "./types"
import type { PreparedImage } from "./ocr"

function clampRect(rect: PixelRect, width: number, height: number, kx: number, ky: number) {
  const x0 = Math.max(0, Math.min(width - 1, Math.floor(rect.x * kx)))
  const y0 = Math.max(0, Math.min(height - 1, Math.floor(rect.y * ky)))
  const x1 = Math.max(x0 + 1, Math.min(width, Math.ceil((rect.x + rect.width) * kx)))
  const y1 = Math.max(y0 + 1, Math.min(height, Math.ceil((rect.y + rect.height) * ky)))
  return { x0, y0, x1, y1 }
}

function fillRect(
  out: Uint8Array,
  width: number,
  box: { x0: number; y0: number; x1: number; y1: number },
  color: [number, number, number],
) {
  for (let y = box.y0; y < box.y1; y++) {
    let i = (y * width + box.x0) * 4
    for (let x = box.x0; x < box.x1; x++, i += 4) {
      out[i] = color[0]
      out[i + 1] = color[1]
      out[i + 2] = color[2]
      out[i + 3] = 255
    }
  }
}

const RAINBOW_STOPS: [number, [number, number, number]][] = [
  [0.0, [255, 59, 48]],
  [0.17, [255, 149, 0]],
  [0.34, [255, 204, 0]],
  [0.52, [52, 199, 89]],
  [0.7, [0, 148, 255]],
  [0.86, [88, 86, 214]],
  [1.0, [175, 82, 222]],
]

function sampleRainbow(t: number): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t))
  for (let i = 0; i < RAINBOW_STOPS.length - 1; i++) {
    const [t0, c0] = RAINBOW_STOPS[i]
    const [t1, c1] = RAINBOW_STOPS[i + 1]
    if (clamped <= t1) {
      const u = t1 > t0 ? (clamped - t0) / (t1 - t0) : 0
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * u),
        Math.round(c0[1] + (c1[1] - c0[1]) * u),
        Math.round(c0[2] + (c1[2] - c0[2]) * u),
      ]
    }
  }
  return RAINBOW_STOPS[RAINBOW_STOPS.length - 1][1]
}

function rainbowRect(
  out: Uint8Array,
  width: number,
  box: { x0: number; y0: number; x1: number; y1: number },
) {
  const dw = Math.max(1, box.x1 - box.x0)
  const rowLut = new Uint8Array(dw * 3)
  const denom = Math.max(1, dw - 1)
  for (let x = 0; x < dw; x++) {
    const [r, g, b] = sampleRainbow(x / denom)
    const o = x * 3
    rowLut[o] = r
    rowLut[o + 1] = g
    rowLut[o + 2] = b
  }
  for (let y = box.y0; y < box.y1; y++) {
    let i = (y * width + box.x0) * 4
    for (let x = 0, o = 0; x < dw; x++, i += 4, o += 3) {
      out[i] = rowLut[o]
      out[i + 1] = rowLut[o + 1]
      out[i + 2] = rowLut[o + 2]
      out[i + 3] = 255
    }
  }
}

function mosaicRect(
  out: Uint8Array,
  width: number,
  box: { x0: number; y0: number; x1: number; y1: number },
  cell: number,
) {
  for (let cy = box.y0; cy < box.y1; cy += cell) {
    const yEnd = Math.min(box.y1, cy + cell)
    for (let cx = box.x0; cx < box.x1; cx += cell) {
      const xEnd = Math.min(box.x1, cx + cell)
      let sr = 0
      let sg = 0
      let sb = 0
      let n = 0
      for (let y = cy; y < yEnd; y++) {
        let i = (y * width + cx) * 4
        for (let x = cx; x < xEnd; x++, i += 4) {
          sr += out[i]
          sg += out[i + 1]
          sb += out[i + 2]
          n++
        }
      }
      if (n === 0) continue
      const r = Math.round(sr / n)
      const g = Math.round(sg / n)
      const b = Math.round(sb / n)
      for (let y = cy; y < yEnd; y++) {
        let i = (y * width + cx) * 4
        for (let x = cx; x < xEnd; x++, i += 4) {
          out[i] = r
          out[i + 1] = g
          out[i + 2] = b
          out[i + 3] = 255
        }
      }
    }
  }
}

/** Reads independent RGBA8 top-left bytes for an image, avoiding extra Data wrappers when toPixels is available. */
function readRgbaPixels(image: UIImage): {
  width: number
  height: number
  scale: number
  colorSpace: "sRGB" | "displayP3"
  bytes: Uint8Array
} | null {
  if (typeof image.toPixels === "function") {
    try {
      const px = image.toPixels({ colorSpace: "sRGB" })
      if (px != null && px.data != null) {
        return {
          width: px.width,
          height: px.height,
          scale: px.scale > 0 ? px.scale : 1,
          colorSpace: px.colorSpace,
          bytes: px.data,
        }
      }
    } catch (e) {
      console.warn("toPixels failed, falling back to getPixelData", e)
    }
  }
  const src = image.getPixelData()
  if (src == null) return null
  const raw = src.data.toUint8Array()
  if (raw == null) return null
  const copy = new Uint8Array(raw.length)
  copy.set(raw)
  return {
    width: src.width,
    height: src.height,
    scale: image.scale > 0 ? image.scale : 1,
    colorSpace: "sRGB",
    bytes: copy,
  }
}

/** Blurs the region on a real copy of the image, then copies those pixels back. */
function blurRect(
  prep: PreparedImage,
  out: Uint8Array,
  width: number,
  rect: PixelRect,
  box: { x0: number; y0: number; x1: number; y1: number },
  radiusPx: number,
): boolean {
  const scale = prep.scale > 0 ? prep.scale : 1
  const crop = prep.image.croppedTo({
    x: rect.x / scale,
    y: rect.y / scale,
    width: Math.max(1, rect.width / scale),
    height: Math.max(1, rect.height / scale),
  })
  if (crop == null) return false
  const blurred = crop.blurred(Math.max(2, radiusPx / scale))
  if (blurred == null) return false
  const src = readRgbaPixels(blurred)
  if (src == null) return false

  const dw = box.x1 - box.x0
  const dh = box.y1 - box.y0
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(src.height - 1, Math.floor((y * src.height) / dh))
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(src.width - 1, Math.floor((x * src.width) / dw))
      const s = (sy * src.width + sx) * 4
      const d = ((box.y0 + y) * width + box.x0 + x) * 4
      out[d] = src.bytes[s]
      out[d + 1] = src.bytes[s + 1]
      out[d + 2] = src.bytes[s + 2]
      out[d + 3] = 255
    }
  }
  return true
}

/**
 * Bakes every enabled finding into a new image. Mosaic cell size follows the text
 * height so small text still gets readable-size blocks.
 */
export function renderMasked(
  prep: PreparedImage,
  findings: Finding[],
  style: MaskStyle,
  color: [number, number, number],
): UIImage {
  const enabled = findings.filter(f => f.enabled)
  if (enabled.length === 0) return prep.image

  const surface = readRgbaPixels(prep.image)
  if (surface == null) return prep.image
  const { width, height, bytes: out } = surface

  const kx = width / Math.max(1, prep.width)
  const ky = height / Math.max(1, prep.height)

  // Base cell size from median text height; faces and large manual regions scale up proportionally.
  const textFindings = enabled.filter(f => f.kind !== "face" && f.kind !== "manual" && f.kind !== "barcode")
  const heights = (textFindings.length > 0 ? textFindings : enabled)
    .map(f => f.rect.height)
    .sort((a, b) => a - b)
  const median = heights[Math.floor(heights.length / 2)] || 16
  const baseCell = Math.max(6, Math.min(48, Math.round(median * 0.55)))
  const baseRadius = Math.max(6, Math.round(median * 0.9))

  for (const finding of enabled) {
    const box = clampRect(finding.rect, width, height, kx, ky)
    const boxShortSide = Math.min(box.x1 - box.x0, box.y1 - box.y0)
    const isAreaRegion = finding.kind === "face" || finding.kind === "manual"
    const cell = isAreaRegion
      ? Math.max(baseCell, Math.min(64, Math.round(boxShortSide * 0.16)))
      : baseCell
    const radius = isAreaRegion
      ? Math.max(baseRadius, Math.min(72, Math.round(boxShortSide * 0.24)))
      : baseRadius
    const rect: PixelRect = {
      x: box.x0 / kx,
      y: box.y0 / ky,
      width: (box.x1 - box.x0) / kx,
      height: (box.y1 - box.y0) / ky,
    }
    if (style === "solid") {
      fillRect(out, width, box, color)
    } else if (style === "rainbow") {
      rainbowRect(out, width, box)
    } else if (style === "blur") {
      let ok = false
      try {
        ok = blurRect(prep, out, width, rect, box, radius)
      } catch (e) {
        console.warn("blur failed, falling back to mosaic", e)
      }
      if (!ok) mosaicRect(out, width, box, cell)
    } else {
      mosaicRect(out, width, box, cell)
    }
  }

  if (typeof UIImage.fromPixels === "function") {
    try {
      return UIImage.fromPixels({
        width,
        height,
        data: out,
        colorSpace: surface.colorSpace,
        scale: surface.scale,
      })
    } catch (e) {
      console.warn("UIImage.fromPixels failed, falling back to fromRGBA", e)
    }
  }
  return UIImage.fromRGBA(width, height, out)
}
