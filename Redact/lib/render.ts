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

/** Blurs the region on a real copy of the image, then copies those pixels back. */
function blurRect(
  prep: PreparedImage,
  out: Uint8Array,
  width: number,
  height: number,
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
  const src = blurred.getPixelData()
  if (src == null) return false
  const bytes = src.data.toUint8Array()
  if (bytes == null) return false

  const dw = box.x1 - box.x0
  const dh = box.y1 - box.y0
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(src.height - 1, Math.floor((y * src.height) / dh))
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(src.width - 1, Math.floor((x * src.width) / dw))
      const s = (sy * src.width + sx) * 4
      const d = ((box.y0 + y) * width + box.x0 + x) * 4
      out[d] = bytes[s]
      out[d + 1] = bytes[s + 1]
      out[d + 2] = bytes[s + 2]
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

  const pixels = prep.image.getPixelData()
  if (pixels == null) return prep.image
  const width = pixels.width
  const height = pixels.height
  const source = pixels.data.toUint8Array()
  if (source == null) return prep.image

  const out = new Uint8Array(source.length)
  out.set(source)

  const kx = width / Math.max(1, prep.width)
  const ky = height / Math.max(1, prep.height)

  // Cell size from the median text height, so a small font does not become a smear.
  const heights = enabled.map(f => f.rect.height).sort((a, b) => a - b)
  const median = heights[Math.floor(heights.length / 2)] || 16
  const cell = Math.max(6, Math.min(48, Math.round(median * 0.55)))
  const radius = Math.max(6, Math.round(median * 0.9))

  for (const finding of enabled) {
    const box = clampRect(finding.rect, width, height, kx, ky)
    const rect: PixelRect = {
      x: box.x0 / kx,
      y: box.y0 / ky,
      width: (box.x1 - box.x0) / kx,
      height: (box.y1 - box.y0) / ky,
    }
    if (style === "solid") {
      fillRect(out, width, box, color)
    } else if (style === "blur") {
      let ok = false
      try {
        ok = blurRect(prep, out, width, height, rect, box, radius)
      } catch (e) {
        console.warn("blur failed, falling back to mosaic", e)
      }
      if (!ok) mosaicRect(out, width, box, cell)
    } else {
      mosaicRect(out, width, box, cell)
    }
  }

  return UIImage.fromRGBA(width, height, out)
}

export function encode(image: UIImage, asJpeg: boolean): Data | null {
  if (asJpeg) return image.toJPEGData(0.92)
  return image.toPNGData()
}
