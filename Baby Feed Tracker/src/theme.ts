import type { DynamicShapeStyle, Font } from "scripting"

export const C = {
  page: { light: "#F8FAFC", dark: "#0B1120" } as DynamicShapeStyle,
  card: { light: "#FFFFFF", dark: "#111827" } as DynamicShapeStyle,
  cardAlt: { light: "#F1F5F9", dark: "#1F2937" } as DynamicShapeStyle,
  header: { light: "#DBEAFE", dark: "#172554" } as DynamicShapeStyle,
  segmented: { light: "#E2E8F0", dark: "#1E293B" } as DynamicShapeStyle,
  primaryText: { light: "#0F172A", dark: "#F8FAFC" } as DynamicShapeStyle,
  secondaryText: { light: "#475569", dark: "#CBD5E1" } as DynamicShapeStyle,
  mutedText: { light: "#64748B", dark: "#94A3B8" } as DynamicShapeStyle,
  faintText: { light: "#94A3B8", dark: "#64748B" } as DynamicShapeStyle,
  subtleLine: { light: "#E2E8F0", dark: "#334155" } as DynamicShapeStyle,
  selectedText: { light: "#FFFFFF", dark: "#FFFFFF" } as DynamicShapeStyle,
  selectedPill: { light: "#0F172A", dark: "#E2E8F0" } as DynamicShapeStyle,
  selectedPillText: { light: "#FFFFFF", dark: "#0F172A" } as DynamicShapeStyle,
  blueChip: { light: "#EFF6FF", dark: "#1E3A8A" } as DynamicShapeStyle,
  purpleChip: { light: "#F5F3FF", dark: "#3B0764" } as DynamicShapeStyle,
  skyChip: { light: "#E0F2FE", dark: "#0C4A6E" } as DynamicShapeStyle,
  orangeChip: { light: "#FFF7ED", dark: "#7C2D12" } as DynamicShapeStyle,
  floatSurface: { light: "#FFFFFFCC", dark: "#0B1120CC" } as DynamicShapeStyle,
}

/** 品牌色：主操作统一用 accent。 */
export const brand = {
  accent: "#EC4899",
  blue: "#2563EB",
  purple: "#8B5CF6",
  sky: "#0EA5E9",
  brown: "#92400E",
  green: "#10B981",
  teal: "#0F766E",
  indigo: "#6366F1",
  amber: "#F59E0B",
}

/** 记录类型配色，视图与图表共用。 */
export const typeColors: Record<string, string> = {
  formula: brand.amber,
  breast_milk: brand.accent,
  direct_breastfeeding: brand.purple,
  unknown_milk: "#38BDF8",
  solid_food: "#F97316",
  water: brand.sky,
  sleep: brand.indigo,
  supplement: brand.green,
  medicine: "#DC2626",
  urination: brand.sky,
  bowel_movement: brand.brown,
  spit_up: "#FB7185",
  crying: "#EAB308",
  temperature: "#EF4444",
  vaccine: "#0EA5A4",
  milestone: "#14B8A6",
  length: brand.indigo,
  weight: brand.teal,
  head: "#7C3AED",
  unknown: "#94A3B8",
}

/** 圆角与间距 token，避免各处手写魔法数。 */
export const R = { card: 20, chip: 14, control: 16 }
export const S = { page: 16, card: 16, gap: 12 }

/**
 * 把设计稿字号映射到系统语义字号，跟随「设置 > 显示与亮度 > 文字大小」。
 * 数字字号是固定磅值，不随动态字体缩放。
 */
export function f(size: number): Font {
  if (size >= 30) return "largeTitle"
  if (size >= 26) return "title"
  if (size >= 21) return "title2"
  if (size >= 19) return "title3"
  if (size >= 16) return "body"
  if (size >= 14) return "subheadline"
  if (size >= 13) return "footnote"
  if (size >= 12) return "caption"
  return "caption2"
}
