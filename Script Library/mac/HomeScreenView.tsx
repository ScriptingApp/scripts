import { NavigationStack } from "scripting";
import { useLibrary } from "../useLibrary";
import { MacLibraryView } from "./LibraryView";

export default function MacHomeScreenView() {
  const library = useLibrary();
  return (
    <NavigationStack>
      <MacLibraryView {...library} onDismiss={() => {}} showDismissButton={false} />
    </NavigationStack>
  );
}
