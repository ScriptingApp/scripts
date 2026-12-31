/** Shared types for the redaction pipeline. */

export interface PixelRect {
  x: number
  y: number
  width: number
  height: number
}

/** One OCR line, in pixels of the upright picture, top-left origin. */
export interface TextLine {
  text: string
  rect: PixelRect
  confidence: number
  /** Native Vision character-range box resolver when `includeRangeGeometry` is supported. */
  rangeRect?: (start: number, end: number) => PixelRect | null
}

export type FindingKind =
  | "phone"
  | "idCard"
  | "bankCard"
  | "email"
  | "url"
  | "ip"
  | "code"
  | "plate"
  | "otp"
  | "secret"
  | "name"
  | "birthDate"
  | "address"
  | "face"
  | "barcode"
  | "ai"
  | "manual"

export interface RuleHit {
  kind: FindingKind
  label: string
  /** UTF-16 offsets into the line text. */
  start: number
  end: number
  text: string
  priority: number
}

export interface Finding {
  id: string
  kind: FindingKind
  label: string
  text: string
  /** Pixels, top-left origin. */
  rect: PixelRect
  lineIndex: number
  enabled: boolean
  /** A late AI result must not override an explicit choice in this editing session. */
  userEdited?: boolean
  source: "rule" | "ai" | "face" | "barcode" | "manual"
}

/** One located machine-readable code (QR / barcode). */
export interface BarcodeObservation {
  rect: PixelRect
  payload: string | null
  symbology: string
}

export type MaskStyle = "mosaic" | "solid" | "blur" | "rainbow"
