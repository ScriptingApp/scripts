import { Button, HStack, Label, ProgressView, Text } from "scripting"
import { brand } from "../theme"

/** Liquid Glass 需要 iOS 26；低版本退回 borderedProminent。 */
export function supportsLiquidGlass(): boolean {
  try {
    return typeof UIGlass !== "undefined" && UIGlass != null
  } catch (_) {
    return false
  }
}

/**
 * 底部圆形主操作按钮。
 * 注意：玻璃材质由 Metal 渲染，preview_ui 截不到的往往就是它本身，不代表没渲染。
 */
export function GlassIconButton(props: {
  systemImage: string
  label: string
  tint?: string
  size?: number
  action: () => void
  disabled?: boolean
}) {
  const size = props.size ?? 64
  return (
    <Button
      title=""
      systemImage={props.systemImage}
      action={props.action}
      buttonStyle={supportsLiquidGlass() ? "glassProminent" : "borderedProminent"}
      buttonBorderShape="circle"
      controlSize="extraLarge"
      tint={(props.tint ?? brand.accent) as any}
      frame={{ width: size, height: size }}
      disabled={props.disabled}
      accessibilityLabel={props.label}
      accessibilityHint={props.label}
    />
  )
}

export function SavingButtonLabel(props: { title: string }) {
  return (
    <HStack spacing={8}>
      <ProgressView accessibilityHidden />
      <Text>{props.title}</Text>
    </HStack>
  )
}

/** 底部全宽主按钮（添加页保存）：glassProminent 胶囊。 */
export function GlassPrimaryButton(props: {
  title: string
  systemImage?: string
  action: () => void
  disabled?: boolean
  savingTitle?: string
}) {
  return (
    <Button
      action={props.action}
      buttonStyle={supportsLiquidGlass() ? "glassProminent" : "borderedProminent"}
      buttonBorderShape="capsule"
      controlSize="large"
      tint={brand.accent as any}
      frame={{ maxWidth: "infinity" }}
      disabled={props.disabled || props.savingTitle != null}
    >
      <HStack frame={{ maxWidth: "infinity", alignment: "center" }}>
        {props.savingTitle != null
          ? <SavingButtonLabel title={props.savingTitle} />
          : <Label title={props.title} systemImage={props.systemImage ?? "checkmark"} />}
      </HStack>
    </Button>
  )
}
