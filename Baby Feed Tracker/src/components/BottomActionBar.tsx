import { HStack } from "scripting"

/** safeAreaInset.bottom 的承载容器：透明、居中，不加背景。 */
export function BottomActionBar(props: { children: any; fullWidth?: boolean }) {
  return (
    <HStack
      spacing={12}
      padding={{ horizontal: 20, top: 6, bottom: 10 }}
      frame={{ maxWidth: "infinity", alignment: "center" }}
    >
      {props.children}
    </HStack>
  )
}
