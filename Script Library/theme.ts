import {
  Device,
  gradient,
  type Color,
  type CommonViewProps,
  type DynamicShapeStyle,
  type Shape,
} from "scripting";

const systemMajorVersion = Number.parseInt(
  String(Device.systemVersion ?? "").split(".")[0] || "0",
  10,
);

export const supportsLiquidGlass =
  systemMajorVersion >= 26 && typeof UIGlass !== "undefined";

export const primaryButtonStyle: "glassProminent" | "borderedProminent" =
  supportsLiquidGlass ? "glassProminent" : "borderedProminent";
export const secondaryButtonStyle: "glass" | "bordered" = supportsLiquidGlass
  ? "glass"
  : "bordered";
export const primaryButtonTint = "systemBlue" as unknown as Color;

export const detailActionStyle = {
  buttonStyle: secondaryButtonStyle,
  buttonBorderShape: "capsule",
  controlSize: "regular",
  tint: "systemBlue",
} as const;

const CARD_BACKGROUND: DynamicShapeStyle = {
  light: "rgba(255,255,255,0.76)",
  dark: "rgba(255,255,255,0.10)",
} as unknown as DynamicShapeStyle;

export const PAGE_BACKGROUND: DynamicShapeStyle = {
  light: "#F2F2F7",
  dark: "#1C1C1E",
} as unknown as DynamicShapeStyle;

const ICON_COLOR_RGB: Record<string, [number, number, number]> = {
  blue: [0, 122, 255],
  cyan: [50, 173, 230],
  gray: [142, 142, 147],
  green: [52, 199, 89],
  indigo: [88, 86, 214],
  mint: [0, 199, 190],
  orange: [255, 149, 0],
  pink: [255, 45, 85],
  purple: [175, 82, 222],
  red: [255, 59, 48],
  teal: [48, 176, 199],
  yellow: [255, 204, 0],
  systemBlue: [10, 132, 255],
  systemIndigo: [88, 86, 214],
  systemPurple: [175, 82, 222],
  systemPink: [255, 45, 85],
  systemRed: [255, 59, 48],
  systemOrange: [255, 149, 0],
  systemYellow: [255, 204, 0],
  systemGreen: [52, 199, 89],
  systemTeal: [48, 176, 199],
  systemMint: [0, 199, 190],
  systemCyan: [50, 173, 230],
  systemGray: [142, 142, 147],
};

const MAX_GRADIENT_CACHE_SIZE = 256;

function parseIconColor(value: string): [number, number, number] {
  const normalized = value.trim().toLowerCase();
  const namedKey = Object.keys(ICON_COLOR_RGB).find(
    (key) => key.toLowerCase() === normalized,
  );
  const named = namedKey ? ICON_COLOR_RGB[namedKey] : undefined;
  if (named) return named;
  const hex = normalized.replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(hex)) {
    return [
      Number.parseInt(hex[0] + hex[0], 16),
      Number.parseInt(hex[1] + hex[1], 16),
      Number.parseInt(hex[2] + hex[2], 16),
    ];
  }
  if (/^[0-9a-f]{6,8}$/i.test(hex)) {
    return [
      Number.parseInt(hex.slice(0, 2), 16),
      Number.parseInt(hex.slice(2, 4), 16),
      Number.parseInt(hex.slice(4, 6), 16),
    ];
  }
  const rgb = normalized.match(
    /^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)/,
  );
  if (rgb) {
    return [
      Math.max(0, Math.min(255, Math.round(Number(rgb[1])))),
      Math.max(0, Math.min(255, Math.round(Number(rgb[2])))),
      Math.max(0, Math.min(255, Math.round(Number(rgb[3])))),
    ];
  }
  return ICON_COLOR_RGB.systemIndigo;
}

type GradientStops = readonly [number, number, number];

function createTintGradient(middle: number, light: GradientStops, dark: GradientStops) {
  const cache = new Map<string, DynamicShapeStyle>();
  const locations = [0, middle, 1];

  return (iconColor: string, opacity = 1): DynamicShapeStyle => {
    const key = opacity + ":" + iconColor.trim().toLowerCase();
    const cached = cache.get(key);
    if (cached) return cached;

    // Fold background opacity into each stop without dimming the glass or text.
    const [red, green, blue] = parseIconColor(iconColor);
    function style(alphas: GradientStops) {
      return gradient("linear", {
        stops: alphas.map((alpha, index) => ({
          color: `rgba(${red}, ${green}, ${blue}, ${alpha * opacity})` as Color,
          location: locations[index],
        })),
        startPoint: "topLeading",
        endPoint: "bottomTrailing",
      });
    }

    const value = { light: style(light), dark: style(dark) };
    if (cache.size >= MAX_GRADIENT_CACHE_SIZE) cache.clear();
    cache.set(key, value);
    return value;
  };
}

export const scriptTintGradient = createTintGradient(
  0.55, [0.24, 0.12, 0.05], [0.32, 0.16, 0.08],
);

export const featuredTintGradient = createTintGradient(
  0.52, [0.38, 0.2, 0.08], [0.44, 0.22, 0.1],
);

export const BLUE_CHIP_BACKGROUND: DynamicShapeStyle = {
  light: "#E3F0FF",
  dark: "#102F4F",
} as unknown as DynamicShapeStyle;

export const ORANGE_CHIP_BACKGROUND: DynamicShapeStyle = {
  light: "#FFEBD6",
  dark: "#3B2A10",
} as unknown as DynamicShapeStyle;

export function roundedShape(cornerRadius: number): Shape {
  return { type: "rect", cornerRadius, style: "continuous" };
}

export function glassSurface(
  cornerRadius: number,
  interactive = false,
  material: "regular" | "clear" = "regular",
): CommonViewProps {
  const shape = roundedShape(cornerRadius);
  if (supportsLiquidGlass) {
    return {
      glassEffect: {
        glass: (material === "clear" ? UIGlass.clear() : UIGlass.regular()).interactive(interactive),
        shape,
      },
      shadow:
        material === "clear"
          ? { color: "clear" as unknown as Color, radius: 0, x: 0, y: 0 }
          : undefined,
    };
  }
  return {
    background: {
      style: CARD_BACKGROUND,
      shape,
    },
  };
}
