import type { DynamicShapeStyle } from "scripting"
import { Widget } from "scripting"

export const W = {
  page: { light: "#FFF7ED", dark: "#0B1120" } as DynamicShapeStyle,
  panel: { light: "rgba(255,255,255,0.86)", dark: "rgba(17,24,39,0.88)" } as DynamicShapeStyle,
  panelSoft: { light: "#FFF1F2", dark: "#1F2937" } as DynamicShapeStyle,
  line: { light: "rgba(226,232,240,0.9)", dark: "rgba(51,65,85,0.8)" } as DynamicShapeStyle,
  text: { light: "#0F172A", dark: "#F8FAFC" } as DynamicShapeStyle,
  subtext: { light: "#64748B", dark: "#CBD5E1" } as DynamicShapeStyle,
  faint: { light: "#94A3B8", dark: "#64748B" } as DynamicShapeStyle,
  actionBg: { light: "#FFFFFF", dark: "#111827" } as DynamicShapeStyle,
  actionPressed: { light: "#DBEAFE", dark: "#172554" } as DynamicShapeStyle,
}

/**
 * 透明 / 毛玻璃背景模式：系统会自己画背景，
 * 这里不能再铺实色，否则会出现「白卡片糊在壁纸上」。
 * 统一改成半透明白 + 白字。
 */
export const T = {
  panel: { light: "rgba(17,24,39,0.42)", dark: "rgba(17,24,39,0.48)" } as DynamicShapeStyle,
  chip: { light: "rgba(255,255,255,0.14)", dark: "rgba(255,255,255,0.12)" } as DynamicShapeStyle,
  line: { light: "rgba(255,255,255,0.22)", dark: "rgba(255,255,255,0.18)" } as DynamicShapeStyle,
  scrim: { light: "rgba(15,23,42,0.24)", dark: "rgba(15,23,42,0.30)" } as DynamicShapeStyle,
  text: { light: "#FFFFFF", dark: "#FFFFFF" } as DynamicShapeStyle,
  subtext: { light: "rgba(255,255,255,0.86)", dark: "rgba(255,255,255,0.80)" } as DynamicShapeStyle,
  faint: { light: "rgba(255,255,255,0.66)", dark: "rgba(255,255,255,0.58)" } as DynamicShapeStyle,
  accent: "#93C5FD",
}

export function isTransparentWidget() {
  try {
    return Widget.isTransparentMode || Widget.isBlurMode || Widget.isTransparentBackground
  } catch (_) {
    return false
  }
}

/** 透明模式用 T，普通模式用 W。 */
export function palette() {
  return isTransparentWidget() ? T : W
}

export const radius = {
  card: 22,
  panel: 18,
  chip: 10,
  button: 14,
}

export { f } from "../theme"
