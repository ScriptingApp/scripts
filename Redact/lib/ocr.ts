import type { PixelRect, TextLine } from "./types"

export interface PreparedImage {
  /** Upright image, EXIF orientation already baked in. */
  image: UIImage
  /** Pixel width. */
  width: number
  /** Pixel height. */
  height: number
  /** Pixels per point, i.e. what to divide a pixel coordinate by for `croppedTo`. */
  scale: number
}

/**
 * Bakes the EXIF orientation into the pixels so Vision boxes and our own pixel
 * work share one coordinate space (top-left origin, pixels).
 * Optional `maxLongSidePx` caps decoded resolution in memory-constrained Share Extensions.
 */
export function prepare(image: UIImage, maxLongSidePx?: number): PreparedImage {
  let upright = image
  const rawScale = image.scale > 0 ? image.scale : 1
  const rawLongPx = Math.max(image.width * rawScale, image.height * rawScale)
  const clampRatio =
    maxLongSidePx != null && maxLongSidePx > 0 && rawLongPx > maxLongSidePx
      ? maxLongSidePx / rawLongPx
      : 1

  try {
    const rendered = image.renderedIn({
      width: Math.max(1, image.width * clampRatio),
      height: Math.max(1, image.height * clampRatio),
    })
    if (rendered != null) upright = rendered
  } catch (e) {
    console.warn("normalize image failed", e)
  }
  const scale = upright.scale > 0 ? upright.scale : 1
  return {
    image: upright,
    width: Math.max(1, Math.round(upright.width * scale)),
    height: Math.max(1, Math.round(upright.height * scale)),
    scale,
  }
}

const VISION_LONG_SIDE = 3000

function downscaledForVision(prep: PreparedImage): UIImage {
  const long = Math.max(prep.width, prep.height)
  if (long <= VISION_LONG_SIDE) return prep.image
  const k = VISION_LONG_SIDE / long
  try {
    const smaller = prep.image.renderedIn({
      width: prep.image.width * k,
      height: prep.image.height * k,
    })
    if (smaller != null) return smaller
  } catch (e) {
    console.warn("downscale for vision failed", e)
  }
  return prep.image
}

/** Maps a Vision boundingBox (bottom-left normalized or pixel) to top-left full-res pixels. */
function visionBoxToPixels(
  box: { x: number; y: number; width: number; height: number },
  prep: PreparedImage,
): PixelRect {
  const normalized = box.x <= 1.5 && box.y <= 1.5 && box.width <= 1.5 && box.height <= 1.5
  if (normalized) {
    return {
      x: box.x * prep.width,
      y: (1 - box.y - box.height) * prep.height,
      width: box.width * prep.width,
      height: box.height * prep.height,
    }
  }
  return {
    x: box.x,
    y: prep.height - (box.y + box.height),
    width: box.width,
    height: box.height,
  }
}

/** Runs Vision OCR and maps every line box into full-resolution pixels. */
export async function readLines(prep: PreparedImage, languages: string[]): Promise<TextLine[]> {
  const target = downscaledForVision(prep)
  const result = await Vision.recognizeText(target, {
    recognitionLevel: "accurate",
    recognitionLanguages: languages,
    usesLanguageCorrection: false,
    minimumTextHeight: 0.01,
    includeRangeGeometry: true,
  })

  const lines: TextLine[] = []
  for (const candidate of result.candidates) {
    const box = candidate.boundingBox
    if (box == null) continue
    const rect = visionBoxToPixels(box, prep)
    if (rect.width < 2 || rect.height < 2) continue

    let rangeRect: ((start: number, end: number) => PixelRect | null) | undefined
    if (typeof candidate.boundingBoxForRange === "function") {
      const textLen = candidate.content.length
      rangeRect = (start: number, end: number): PixelRect | null => {
        try {
          const s = Math.max(0, Math.min(textLen, Math.trunc(start)))
          const e = Math.max(s, Math.min(textLen, Math.trunc(end)))
          if (e <= s) return null
          const quad = candidate.boundingBoxForRange!({ location: s, length: e - s })
          if (quad == null || quad.boundingBox == null) return null
          const raw = visionBoxToPixels(quad.boundingBox, prep)
          if (raw.width < 2 || raw.height < 2) return null
          const padX = Math.min(3, raw.width * 0.05)
          const padY = Math.max(1, raw.height * 0.1)
          const x = Math.max(0, raw.x - padX)
          const y = Math.max(0, raw.y - padY * 0.5)
          return {
            x,
            y,
            width: Math.min(prep.width - x, raw.width + padX * 2),
            height: Math.min(prep.height - y, raw.height + padY),
          }
        } catch {
          return null
        }
      }
    }

    lines.push({ text: candidate.content, rect, confidence: candidate.confidence, rangeRect })
  }
  return lines
}

/**
 * Crops and upscales a targeted region of interest (such as an ID card's Name slot)
 * and re-runs Vision OCR with language correction enabled so noisy guilloche backgrounds
 * don't cause short names to be dropped.
 */
export async function recognizeRegionText(
  prep: PreparedImage,
  roi: PixelRect,
  languages: string[],
): Promise<TextLine[]> {
  try {
    const scale = prep.scale > 0 ? prep.scale : 1
    const rx = Math.max(0, Math.min(prep.width - 8, roi.x))
    const ry = Math.max(0, Math.min(prep.height - 8, roi.y))
    const rw = Math.max(8, Math.min(prep.width - rx, roi.width))
    const rh = Math.max(8, Math.min(prep.height - ry, roi.height))

    const crop = prep.image.croppedTo({
      x: rx / scale,
      y: ry / scale,
      width: rw / scale,
      height: rh / scale,
    })
    if (crop == null) return []

    let target = crop
    const cropScale = crop.scale > 0 ? crop.scale : scale
    const cropPxW = Math.max(1, crop.width * cropScale)
    if (cropPxW < 560) {
      const upK = Math.min(3, 560 / cropPxW)
      try {
        const up = crop.renderedIn({ width: crop.width * upK, height: crop.height * upK })
        if (up != null) target = up
      } catch {}
    }

    const targetScale = target.scale > 0 ? target.scale : cropScale
    const targetPxW = Math.max(1, target.width * targetScale)
    const targetPxH = Math.max(1, target.height * targetScale)

    const result = await Vision.recognizeText(target, {
      recognitionLevel: "accurate",
      recognitionLanguages: languages,
      usesLanguageCorrection: true,
      minimumTextHeight: 0.02,
    })

    const out: TextLine[] = []
    for (const candidate of result.candidates) {
      const box = candidate.boundingBox
      if (box == null) continue
      const normalized = box.x <= 1.5 && box.y <= 1.5 && box.width <= 1.5 && box.height <= 1.5
      const nx = normalized ? box.x : box.x / targetPxW
      const ny = normalized ? box.y : box.y / targetPxH
      const nw = normalized ? box.width : box.width / targetPxW
      const nh = normalized ? box.height : box.height / targetPxH
      const rect: PixelRect = {
        x: rx + nx * rw,
        y: ry + (1 - ny - nh) * rh,
        width: nw * rw,
        height: nh * rh,
      }
      if (rect.width < 2 || rect.height < 2) continue
      out.push({ text: candidate.content, rect, confidence: candidate.confidence })
    }
    return out
  } catch (e) {
    console.warn("recognizeRegionText failed", e)
    return []
  }
}

/** Detects human faces on-device via Vision and returns slightly padded pixel rectangles. */
export async function detectFaceRects(prep: PreparedImage): Promise<PixelRect[]> {
  try {
    if (typeof Vision === "undefined" || typeof Vision.detectFaces !== "function") return []
    const target = downscaledForVision(prep)
    const observations = await Vision.detectFaces(target)
    const rects: PixelRect[] = []
    for (const obs of observations) {
      if (obs == null || obs.boundingBox == null || obs.confidence < 0.3) continue
      const raw = visionBoxToPixels(obs.boundingBox, prep)
      if (raw.width < 12 || raw.height < 12) continue
      const padX = raw.width * 0.08
      const padY = raw.height * 0.1
      const x = Math.max(0, raw.x - padX)
      const y = Math.max(0, raw.y - padY)
      const width = Math.min(prep.width - x, raw.width + padX * 2)
      const height = Math.min(prep.height - y, raw.height + padY * 2)
      rects.push({ x, y, width, height })
    }
    return rects
  } catch (e) {
    console.warn("detectFaces failed", e)
    return []
  }
}
