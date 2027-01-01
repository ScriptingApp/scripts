import type { RegistryEntry } from "./registry"
import { t } from "./i18n"

export async function launchInstall(
  entry: RegistryEntry,
  scheme: string | null,
  approved?: RegistryEntry,
): Promise<boolean> {
  if (entry.status === "unavailable" || !scheme) {
    await Dialog.alert({
      title: t("install"),
      message: t(entry.status === "unavailable" ? "unavailable" : "noInstallUrl"),
    })
    return false
  }
  // Approval is scoped to the exact entry shown on the review sheet.
  if (entry.trust !== "official" && approved !== entry) return false
  return Safari.openURL(scheme)
}

export const visit = (url: string) => () => {
  void Safari.openURL(url)
}

export function copyToPasteboard(value: string): Promise<void> {
  return Pasteboard.setString(value)
}
