import type { BarcodeObservation, PixelRect, TextLine } from "./types"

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

export interface PrepareConstraints {
  maxLongSidePx?: number
  maxPixels?: number
}

const MAX_PIXEL_BUFFER_BYTES = 64 * 1024 * 1024

function resolveClampRatio(
  rawW: number,
  rawH: number,
  constraints?: number | PrepareConstraints,
): number {
  const maxLongSidePx = typeof constraints === "number" ? constraints : constraints?.maxLongSidePx
  const maxPixels = typeof constraints === "number" ? undefined : constraints?.maxPixels
  const rawLongPx = Math.max(rawW, rawH)
  const rawPixels = rawW * rawH
  let ratio = 1
  if (maxLongSidePx != null && maxLongSidePx > 0 && rawLongPx > maxLongSidePx) {
    ratio = Math.min(ratio, maxLongSidePx / rawLongPx)
  }
  if (maxPixels != null && maxPixels > 0 && rawPixels > maxPixels) {
    ratio = Math.min(ratio, Math.sqrt(maxPixels / rawPixels))
  }
  return ratio
}

/**
 * Downsamples large images with UIImage.preparingThumbnail so ImageIO can sub-sample
 * JPEG/HEIF frames without decompressing a multi-megapixel bitmap into RAM first.
 */
function downsampleThumbnail(image: UIImage, targetLongPx: number, rawLongPx: number): UIImage | null {
  if (typeof image.preparingThumbnail !== "function") return null
  try {
    const first = image.preparingThumbnail({ width: targetLongPx, height: targetLongPx })
    if (first == null) return null
    const s1 = first.scale > 0 ? first.scale : 1
    const long1 = Math.max(first.width * s1, first.height * s1)
    if (long1 > targetLongPx * 1.25) {
      // If UIKit multiplied `size` by screen scale (e.g. 3x) and clamped against rawLongPx,
      // step down by the 3x factor directly instead of deriving a ratio from the clamped size.
      const clampedAtSource = rawLongPx > 0 && long1 >= rawLongPx * 0.98
      const adjusted = Math.max(
        1,
        Math.round(clampedAtSource ? targetLongPx / 3 : (targetLongPx * targetLongPx) / long1),
      )
      return image.preparingThumbnail({ width: adjusted, height: adjusted }) ?? first
    }
    return first
  } catch (e) {
    console.warn("preparingThumbnail failed", e)
    return null
  }
}

function normalizeViaPixels(image: UIImage, targetScale = 1): UIImage | null {
  if (typeof image.toPixels !== "function" || typeof UIImage.fromPixels !== "function") {
    return null
  }
  try {
    const scale = image.scale > 0 ? image.scale : 1
    const estBytes = Math.round(image.width * scale) * Math.round(image.height * scale) * 4
    if (estBytes > MAX_PIXEL_BUFFER_BYTES) return null
    const px = image.toPixels({ colorSpace: "sRGB" })
    if (px == null || px.width * px.height * 4 > MAX_PIXEL_BUFFER_BYTES) return null
    return UIImage.fromPixels({
      width: px.width,
      height: px.height,
      data: px.data,
      colorSpace: "sRGB",
      scale: targetScale,
    })
  } catch (e) {
    console.warn("normalizeViaPixels failed", e)
    return null
  }
}

/**
 * Bakes EXIF orientation into upright RGBA8 sRGB pixels so Vision boxes and pixel
 * edits share one top-left coordinate space, while avoiding oversized intermediate
 * canvases in memory-constrained Share Extensions.
 */
export function prepare(
  image: UIImage,
  constraints?: number | PrepareConstraints,
): PreparedImage {
  const rawScale = image.scale > 0 ? image.scale : 1
  const rawW = Math.max(1, image.width * rawScale)
  const rawH = Math.max(1, image.height * rawScale)
  const clampRatio = resolveClampRatio(rawW, rawH, constraints)
  const orientation = image.imageOrientation ?? "up"

  let upright = image

  if (clampRatio >= 0.999 && orientation === "up") {
    // Fast path for upright screenshots within pixel budget: avoid duplicating bitmap.
    const scale = upright.scale > 0 ? upright.scale : 1
    return {
      image: upright,
      width: Math.max(1, Math.round(upright.width * scale)),
      height: Math.max(1, Math.round(upright.height * scale)),
      scale,
    }
  }

  let working: UIImage = image
  if (clampRatio < 0.999) {
    const rawLong = Math.max(rawW, rawH)
    const targetLongPx = Math.max(1, Math.round(rawLong * clampRatio))
    const thumb = downsampleThumbnail(image, targetLongPx, rawLong)
    if (thumb != null) working = thumb
  }

  const normalized = normalizeViaPixels(working, 1)
  if (normalized != null) {
    upright = normalized
  } else {
    try {
      const workScale = working.scale > 0 ? working.scale : 1
      const ratio = working === image ? clampRatio : 1
      const rendered = working.renderedIn({
        width: Math.max(1, (working.width * ratio) / (working === image ? 1 : workScale)),
        height: Math.max(1, (working.height * ratio) / (working === image ? 1 : workScale)),
      })
      if (rendered != null) upright = rendered
      else upright = working
    } catch (e) {
      console.warn("normalize image failed", e)
      upright = working
    }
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
  const thumb = downsampleThumbnail(prep.image, VISION_LONG_SIDE, long)
  if (thumb != null) return thumb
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
  const recognizeOptions = {
    recognitionLevel: "accurate",
    recognitionLanguages: languages,
    usesLanguageCorrection: false,
    minimumTextHeight: 0.01,
    includeRangeGeometry: true,
  } as RecognizeTextOptions
  const result = await Vision.recognizeText(target, recognizeOptions)

  const lines: TextLine[] = []
  for (const candidate of result.candidates) {
    const box = candidate.boundingBox
    if (box == null) continue
    const rect = visionBoxToPixels(box, prep)
    if (rect.width < 2 || rect.height < 2) continue

    const rangeFn = (candidate as {
      boundingBoxForRange?: (range: { location: number; length: number }) => {
        boundingBox?: { x: number; y: number; width: number; height: number }
      } | null
    }).boundingBoxForRange
    let rangeRect: ((start: number, end: number) => PixelRect | null) | undefined
    if (typeof rangeFn === "function") {
      const textLen = candidate.content.length
      rangeRect = (start: number, end: number): PixelRect | null => {
        try {
          const s = Math.max(0, Math.min(textLen, Math.trunc(start)))
          const e = Math.max(s, Math.min(textLen, Math.trunc(end)))
          if (e <= s) return null
          const quad = rangeFn({ location: s, length: e - s })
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

/** Detects QR codes & barcodes via Vision and returns padded pixel rectangles with payloads. */
export async function detectBarcodeRects(prep: PreparedImage): Promise<BarcodeObservation[]> {
  try {
    if (typeof Vision === "undefined" || typeof Vision.detectBarcodes !== "function") return []
    const target = downscaledForVision(prep)
    const observations = await Vision.detectBarcodes(target)
    const out: BarcodeObservation[] = []
    for (const obs of observations) {
      if (obs == null || obs.boundingBox == null) continue
      const raw = visionBoxToPixels(obs.boundingBox, prep)
      if (raw.width < 8 || raw.height < 8) continue
      const padX = Math.min(6, raw.width * 0.06)
      const padY = Math.min(6, raw.height * 0.06)
      const x = Math.max(0, raw.x - padX)
      const y = Math.max(0, raw.y - padY)
      out.push({
        rect: {
          x,
          y,
          width: Math.min(prep.width - x, raw.width + padX * 2),
          height: Math.min(prep.height - y, raw.height + padY * 2),
        },
        payload: obs.payload,
        symbology: String(obs.symbology ?? "barcode"),
      })
    }
    return out
  } catch (e) {
    console.warn("detectBarcodes failed", e)
    return []
  }
}
