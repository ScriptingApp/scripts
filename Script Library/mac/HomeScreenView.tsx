import { GeometryReader, NavigationStack } from "scripting";
import { useLibrary } from "../useLibrary";
import { columnCount } from "./gridWindow";
import { MacLibraryView } from "./LibraryView";

export default function MacHomeScreenView() {
  const library = useLibrary();
  return (
    <NavigationStack>
      <GeometryReader>
        {({ size }) => (
          <MacLibraryView {...library} homeColumns={columnCount(size.width)} />
        )}
      </GeometryReader>
    </NavigationStack>
  );
}
