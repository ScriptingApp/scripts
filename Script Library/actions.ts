import { installScheme, type RegistryEntry } from "./registry"
import { t } from "./i18n"

declare const Safari: {
  openURL: (url: string) => void | Promise<boolean>
}

declare const Dialog: {
  alert: (options: { title?: string; message: string; buttonLabel?: string }) => Promise<void>
  confirm: (options: {
    title?: string
    message: string
    confirmLabel?: string
    cancelLabel?: string
  }) => Promise<boolean>
}

declare const Pasteboard: {
  setString: (value: string) => void | Promise<void>
}

export async function launchInstall(entry: RegistryEntry): Promise<boolean> {
  const scheme = installScheme(entry)
  if (!scheme) {
    await Dialog.alert({
      title: t("install"),
      message: t("noInstallUrl"),
    })
    return false
  }
  if (entry.trust !== "official") {
    const confirmed = await Dialog.confirm({
      title: t("unverifiedTitle"),
      message: t("unverifiedConfirm"),
      confirmLabel: t("installShort"),
      cancelLabel: t("cancel"),
    })
    if (!confirmed) return false
  }
  await Promise.resolve(Safari.openURL(scheme))
  return true
}

export async function openExternalUrl(url: string): Promise<void> {
  await Promise.resolve(Safari.openURL(url))
}

export async function copyToPasteboard(value: string): Promise<void> {
  await Promise.resolve(Pasteboard.setString(value))
}
