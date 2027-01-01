import { Rectangle, type DynamicShapeStyle } from "scripting"
import { pageWash } from "./theme"

// The gradient spans the navigation container once. Only this decorative
// layer extends past the safe area, leaving the controls and keyboard alone.
export function PageBackground({ wash = pageWash }: { wash?: DynamicShapeStyle }) {
  return <Rectangle fill={wash} ignoresSafeArea={true} allowsHitTesting={false} accessibilityHidden />
}
