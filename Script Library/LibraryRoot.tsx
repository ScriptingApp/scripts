import {
  Button,
  Device,
  GeometryReader,
  NamespaceReader,
  NavigationStack,
  ProgressView,
  Text,
  VStack,
} from "scripting"
import { IOSLibraryTabs } from "./ios/LibraryTabs"
import { MacLibraryView } from "./mac/LibraryView"
import { t } from "./i18n"
import { PageBackground } from "./PageBackground"
import { isMac } from "./platform"
import { useLibrary } from "./useLibrary"

export function LibraryRoot({ onDismiss }: { onDismiss?: () => void }) {
  const state = useLibrary()
  if (!state.registry) {
    return (
      <NavigationStack>
        <VStack
          spacing={14}
          padding={24}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          navigationTitle={t("title")}
          navigationBarTitleDisplayMode={isMac ? undefined : "inline"}
          navigationContainerBackground={<PageBackground />}
          toolbarBackgroundVisibility={isMac ? undefined : { visibility: "hidden", bars: ["navigationBar"] }}
          toolbar={
            onDismiss
              ? {
                  topBarLeading: (
                    <Button title="" systemImage="xmark" accessibilityLabel={t("close")} action={onDismiss} />
                  ),
                }
              : undefined
          }
        >
          {state.busy ? (
            <>
              <ProgressView />
              <Text font="headline">{t("loading")}</Text>
            </>
          ) : (
            <>
              <Text font="headline">{t("loadFailedTitle")}</Text>
              <Text foregroundStyle="secondaryLabel" multilineTextAlignment="center">
                {t("loadFailedHint")}
              </Text>
              <Button title={t("retry")} systemImage="arrow.clockwise" action={state.onRefresh} />
            </>
          )}
        </VStack>
      </NavigationStack>
    )
  }
  const library = { ...state, registry: state.registry, onDismiss }
  return (
    <GeometryReader>
      {({ size }) => {
        const width = Math.floor(size.width || Device.sceneBounds?.width || Device.screen.width)
        const content = (namespace?: NamespaceID) =>
          isMac || (Device.isiPad && width >= 755) ? (
            <MacLibraryView library={library} width={width} namespace={namespace} />
          ) : (
            <IOSLibraryTabs library={library} width={width} namespace={namespace} />
          )
        return isMac || parseInt(Device.systemVersion, 10) < 18 ? (
          content()
        ) : (
          <NamespaceReader>{content}</NamespaceReader>
        )
      }}
    </GeometryReader>
  )
}
