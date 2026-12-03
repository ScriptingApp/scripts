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
  | "address"
  | "ai"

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
  source: "rule" | "ai"
}

export type MaskStyle = "mosaic" | "solid" | "blur"
