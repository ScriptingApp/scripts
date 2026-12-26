import {
  Button,
  Navigation,
  NavigationStack,
  ProgressView,
  Script,
  ScrollView,
  Text,
  VStack,
} from "scripting";

import { IOSLibraryTabs } from "./ios/LibraryTabs";
import { MacLibraryView } from "./mac/LibraryView";
import { t } from "./i18n";
import { useLibrary } from "./useLibrary";
import { isMac } from "./platform";
import { PAGE_BACKGROUND } from "./theme";

function IOSLoadingView(props: {
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
}) {
  return (
    <NavigationStack presentationBackground={PAGE_BACKGROUND}>
      <ScrollView
        navigationTitle={t("title")}
        navigationBarTitleDisplayMode="inline"
        navigationContainerBackground={PAGE_BACKGROUND}
        background={PAGE_BACKGROUND}
        toolbarBackgroundVisibility={{ visibility: "hidden", bars: ["navigationBar"] }}
        toolbar={{
          topBarTrailing: props.loading ? (
            <ProgressView />
          ) : (
            <Button
              title=""
              systemImage="arrow.clockwise"
              accessibilityLabel={t("retry")}
              action={() => {
                void props.onRefresh();
              }}
            />
          ),
        }}
      >
        <VStack
          alignment="center"
          spacing={10}
          padding={{ horizontal: 20, vertical: 56 }}
          frame={{ maxWidth: "infinity", alignment: "center" }}
        >
          {props.loading ? <ProgressView /> : null}
          <Text font="headline">
            {props.error ? t("loadFailedTitle") : t("loading")}
          </Text>
          {props.error ? (
            <Text foregroundStyle="secondaryLabel" multilineTextAlignment="center">
              {t("loadFailedHint") + "\n" + props.error}
            </Text>
          ) : null}
        </VStack>
      </ScrollView>
    </NavigationStack>
  );
}

function App() {
  const dismiss = Navigation.useDismiss();
  const library = useLibrary();
  if (!isMac) {
    if (!library.registry) {
      return <IOSLoadingView loading={library.loading} error={library.error} onRefresh={library.onRefresh} />;
    }
    return <IOSLibraryTabs {...library} registry={library.registry} onDismiss={dismiss} />;
  }
  return (
    <NavigationStack>
      <MacLibraryView {...library} onDismiss={dismiss} />
    </NavigationStack>
  );
}

async function run() {
  await Navigation.present(<App />);
  Script.exit();
}

run().catch(function (error) {
  console.error(error);
  Script.exit();
});
