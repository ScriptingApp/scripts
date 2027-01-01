import {
  Button,
  Device,
  EmptyView,
  GeometryReader,
  NamespaceReader,
  NavigationStack,
  ProgressView,
  Text,
  VStack,
  ZStack,
} from "scripting"
import { IOSLibraryTabs } from "./ios/LibraryTabs"
import { MacLibraryView } from "./mac/LibraryView"
import { t } from "./i18n"
import { LibraryLoading } from "./LibraryLoading"
import { PageBackground } from "./PageBackground"
import { isMac } from "./platform"
import { SettingsSheet } from "./components"
import { useLibrary, type LibraryState } from "./useLibrary"

export function LibraryRoot({ onDismiss }: { onDismiss?: () => void }) {
  const state = useLibrary()
  return (
    <ZStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      sheet={{
        isPresented: state.showSettings,
        onChanged: state.onSettingsChanged,
        content: state.showSettings ? <SettingsSheet library={state} /> : <EmptyView />,
      }}
    >
      <LibraryContent state={state} onDismiss={onDismiss} />
    </ZStack>
  )
}

function LibraryContent({ state, onDismiss }: { state: LibraryState; onDismiss?: () => void }) {
  if (!state.registry?.scripts.length) {
    const active = state.sources.rows.some((row) => row.enabled)
    const empty = state.registry != null
    const loading = state.sources.rows.some((row) => row.loading && !row.data)
    const title = empty ? "emptyRegistry" : active ? "loadFailedTitle" : "noSources"
    const hint = empty
      ? state.failed
        ? "sourcesFailed"
        : "emptyRegistryHint"
      : active
        ? "loadFailedHint"
        : "noSourcesHint"
    return (
      <NavigationStack>
        <VStack
          spacing={14}
          padding={24}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          navigationTitle={t("title")}
          navigationBarTitleDisplayMode={isMac ? undefined : "inline"}
          navigationContainerBackground={<PageBackground />}
          toolbarBackgroundVisibility={
            isMac ? undefined : { visibility: "hidden", bars: ["navigationBar"] }
          }
          toolbar={
            onDismiss
              ? {
                  topBarLeading: (
                    <Button
                      title=""
                      systemImage="xmark"
                      accessibilityLabel={t("close")}
                      action={onDismiss}
                    />
                  ),
                }
              : undefined
          }
        >
          {loading ? (
            <LibraryLoading />
          ) : (
            <>
              <Text font="headline">{t(title)}</Text>
              <Text foregroundStyle="secondaryLabel" multilineTextAlignment="center">
                {t(hint)}
              </Text>
              {state.busy ? (
                <ProgressView />
              ) : active ? (
                <Button
                  title={t(empty ? "refresh" : "retry")}
                  systemImage="arrow.clockwise"
                  action={state.onRefresh}
                />
              ) : null}
              <Button
                title={t("settingsTitle")}
                systemImage="gearshape"
                action={() => state.onSettingsChanged(true)}
              />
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
