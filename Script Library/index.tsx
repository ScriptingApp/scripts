import { Navigation, Script } from "scripting"
import { LibraryRoot } from "./LibraryRoot"
import { isMac } from "./platform"

function App() {
  const dismiss = Navigation.useDismiss()
  return <LibraryRoot onDismiss={dismiss} />
}
async function run() {
  try {
    await Navigation.present({
      element: <App />,
      ...(isMac ? {} : { modalPresentationStyle: "fullScreen" as const, newWindow: false }),
    })
  } finally {
    Script.exit()
  }
}
run().catch((error) => console.error(error))
