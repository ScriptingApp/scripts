import { Navigation, Script } from "scripting"
import HomeView from "./src/HomeView"
import { migrateLocalJsonToCloudAndDelete } from "./src/store"

async function run() {
  await migrateLocalJsonToCloudAndDelete()
  await Navigation.present(<HomeView />)
  Script.exit()
}

run()
