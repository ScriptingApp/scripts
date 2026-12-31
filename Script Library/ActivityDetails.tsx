import { ReadmeButton } from "./ReadmeSheet"
import { Button, Divider, HStack, Spacer, Text, VStack } from "scripting"
import { openExternalUrl } from "./actions"
import { formatDateTime, formatSize, t, type StringKey } from "./i18n"
import { accessSummary } from "./labels"
import type { RegistryEntry } from "./registry"
import { HistoryButton } from "./HistoryButton"
import { glassSurface } from "./theme"

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <HStack alignment="top" spacing={10}>
      <Text font="subheadline" foregroundStyle="secondaryLabel">{label}</Text>
      <Spacer />
      <Text font="subheadline" multilineTextAlignment="trailing" textSelection>{value}</Text>
    </HStack>
  )
}

function DownloadFacts({ entry: e }: { entry: RegistryEntry }) {
  if (e.totalDownloadCount == null && e.peakDownloadCount == null) {
    return e.downloadCount == null ? null :
      <Fact label={t("currentDownloads")} value={e.downloadCount.toLocaleString()} />
  }
  return (
    <VStack alignment="leading" spacing={9}>
      <Text font="headline">{t("downloadStats")}</Text>
      <Fact label={t("currentDownloads")} value={e.downloadCount?.toLocaleString() ?? "—"} />
      <Fact label={t("downloads")} value={e.peakDownloadCount?.toLocaleString() ?? "—"} />
      <Fact label={t("totalDownloads")} value={e.totalDownloadCount?.toLocaleString() ?? "—"} />
      <Fact label={t("lastWeek")} value={e.downloadCount7d?.toLocaleString() ?? "—"} />
      <Fact label={t("lastMonth")} value={e.downloadCount30d?.toLocaleString() ?? "—"} />
      {e.downloadTrackedSince ? (
        <Fact label={t("trackingSince")} value={formatDateTime(e.downloadTrackedSince)} />
      ) : null}
      <Text font="caption" foregroundStyle="secondaryLabel">{t("downloadNote")}</Text>
      <Divider />
    </VStack>
  )
}

export function ActivityDetails({ entry: e }: { entry: RegistryEntry }) {
  const facts: [string, string][] = []
  function date(label: StringKey, value?: string) {
    if (value) facts.push([t(label), formatDateTime(value)])
  }
  date("firstSeen", e.addedAt)
  date(e.updatedAtSource === "commit" ? "commitDate" : e.updatedAtSource === "observed" ? "observed" : "updated", e.updatedAt)
  date("versionDate", e.versionUpdatedAt)
  if (e.metadataUpdatedAt !== e.addedAt) date("metadataDate", e.metadataUpdatedAt)
  date("installDate", e.installChangedAt)
  if (e.changeDetectedAt && e.changeDetectedAt !== e.updatedAt && e.changeDetectedAt !== e.addedAt &&
      e.changeDetectedAt !== e.versionUpdatedAt) date("observed", e.changeDetectedAt)
  if (e.previousVersion && e.versionSource !== "fallback") {
    facts.push([t("version"), e.previousVersion + " → " + e.version])
  }
  const summary = accessSummary(e)
  const digest = e.packageSha256 || e.package?.sha256
  const notes = e.changelog || e.releaseNotes
  const commit = e.lastCommitUrl?.startsWith("https://github.com/") ? e.lastCommitUrl : null
  const changelog = e.changelogUrl?.startsWith("https://github.com/") ? e.changelogUrl : null
  return (
    <VStack alignment="leading" spacing={11} padding={15} frame={{ maxWidth: "infinity", alignment: "leading" }} {...glassSurface(18)}>
      {e.status === "unavailable" ? <Text foregroundStyle="systemOrange">{t("unavailable")}</Text> : null}
      {e.changeType && e.changeType !== "new" ? <Text font="headline">{t(e.changeType === "version" ? "versionUpdates" : e.changeType)}</Text> : null}
      {facts.map(([label, value]) => <Fact key={label} label={label} value={value} />)}
      {e.changes?.authorChanged ? <Text foregroundStyle="systemOrange">{t("authorChanged")}</Text> : null}
      {summary ? (
        <VStack alignment="leading" spacing={4}>
          <Text font="subheadline" foregroundStyle="systemOrange">{t("accessUpdates") + " · " + formatDateTime(e.accessChangedAt)}</Text>
          <Text font="footnote" textSelection>{summary}</Text>
        </VStack>
      ) : null}
      {e.lastCommitMessage ? <Text font="footnote" foregroundStyle="secondaryLabel" textSelection>{e.lastCommitMessage}</Text> : null}
      {notes ? <Text font="footnote" textSelection>{notes}</Text> : null}
      {changelog ? (
        <Button title={t("changelog")} systemImage="arrow.up.right" buttonStyle="borderless"
          action={() => { void openExternalUrl(changelog) }} />
      ) : null}
      {e.readmeUrl || commit ? (
        <HStack spacing={10} frame={{ height: 44 }}>
          {e.readmeUrl ? <ReadmeButton entry={e} /> : null}
          {commit ? (
            <HistoryButton
              title={t("viewCommit")}
              symbol="arrow.up.right"
              action={() => { void openExternalUrl(commit) }}
            />
          ) : null}
        </HStack>
      ) : null}
      <Divider />
      <DownloadFacts entry={e} />
      {e.releaseTag ? <Fact label="Release" value={e.releaseTag} /> : null}
      {e.releasePublishedAt ? <Fact label={t("releaseDate")} value={formatDateTime(e.releasePublishedAt)} /> : null}
      {e.packageSize || e.package?.size ? <Fact label={t("packageSize")} value={formatSize(e.packageSize || e.package?.size)} /> : null}
      {e.fileCount ? <Fact label={t("sourceFiles")} value={e.fileCount + " · " + formatSize(e.sourceSize)} /> : null}
      <Fact label={t("platforms")} value={e.platforms?.join(", ") || t("undeclared")} />
      {e.minOSVersion ? <Fact label="OS" value={"≥ " + e.minOSVersion} /> : null}
      {e.minScriptingVersion ? <Fact label="Scripting" value={"≥ " + e.minScriptingVersion} /> : null}
      {e.languages?.length ? <Fact label={t("languages")} value={e.languages.join(", ")} /> : null}
      {e.dependencies?.length ? <Fact label={t("dependencies")} value={e.dependencies.join(", ")} /> : null}
      {digest || e.sha256 ? (
        <VStack alignment="leading" spacing={4}>
          <Text font="caption" foregroundStyle="secondaryLabel">{t(digest ? "packageHash" : "sourceHash")}</Text>
          <Text font="caption2" textSelection>{digest || e.sha256 || ""}</Text>
        </VStack>
      ) : null}
    </VStack>
  )
}
