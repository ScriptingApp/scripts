import { accessSummary } from "./labels"
import type { RegistryEntry } from "./registry"
import { t } from "./i18n"

export async function launchInstall(entry: RegistryEntry, scheme: string | null): Promise<boolean> {
  if (entry.status === "unavailable" || !scheme) {
    await Dialog.alert({
      title: t("install"),
      message: t(entry.status === "unavailable" ? "unavailable" : "noInstallUrl"),
    })
    return false
  }
  if (entry.trust !== "official") {
    const confirmed = await Dialog.confirm({
      title: t("unverifiedTitle"),
      message: [t("unverifiedConfirm"), accessSummary(entry)].filter(Boolean).join("\n\n"),
      confirmLabel: t("installShort"),
      cancelLabel: t("cancel"),
    })
    if (!confirmed) return false
  }
  return Safari.openURL(scheme)
}

export async function openExternalUrl(url: string): Promise<void> {
  await Safari.openURL(url)
}

export function copyToPasteboard(value: string): Promise<void> {
  return Pasteboard.setString(value)
}
