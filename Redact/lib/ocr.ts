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

const OCR_LONG_SIDE = 3000

/** Runs Vision OCR and maps every line box into full-resolution pixels. */
export async function readLines(prep: PreparedImage, languages: string[]): Promise<TextLine[]> {
  let target = prep.image
  const long = Math.max(prep.width, prep.height)
  if (long > OCR_LONG_SIDE) {
    const k = OCR_LONG_SIDE / long
    try {
      const smaller = prep.image.renderedIn({
        width: prep.image.width * k,
        height: prep.image.height * k,
      })
      if (smaller != null) target = smaller
    } catch (e) {
      console.warn("downscale for ocr failed", e)
    }
  }

  const result = await Vision.recognizeText(target, {
    recognitionLevel: "accurate",
    recognitionLanguages: languages,
    usesLanguageCorrection: false,
  })

  const lines: TextLine[] = []
  for (const candidate of result.candidates) {
    const box = candidate.boundingBox
    if (box == null) continue
    const normalized = box.x <= 1.5 && box.y <= 1.5 && box.width <= 1.5 && box.height <= 1.5
    const rect: PixelRect = normalized
      ? {
          x: box.x * prep.width,
          y: (1 - box.y - box.height) * prep.height,
          width: box.width * prep.width,
          height: box.height * prep.height,
        }
      : {
          x: box.x,
          y: prep.height - (box.y + box.height),
          width: box.width,
          height: box.height,
        }
    if (rect.width < 2 || rect.height < 2) continue
    lines.push({ text: candidate.content, rect, confidence: candidate.confidence })
  }
  return lines
}
