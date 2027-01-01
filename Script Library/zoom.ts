import type { CommonViewProps } from "scripting"

export type ZoomSource = NonNullable<CommonViewProps["matchedTransitionSource"]>

// A script may occur in several lists on the same screen.
export function zoomSource(namespace: NamespaceID | undefined, id: string): ZoomSource | undefined {
  return namespace == null ? undefined : { namespace, id }
}

export function zoomTransition(source?: ZoomSource): CommonViewProps["navigationTransition"] {
  return source && { type: "zoom", sourceID: source.id, namespace: source.namespace }
}
