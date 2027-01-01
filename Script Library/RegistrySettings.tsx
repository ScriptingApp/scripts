import { Button, Divider, HStack, Image, ProgressView, Spacer, Text, Toggle, VStack } from "scripting"
import { Fact, Group } from "./ActivityDetails"
import { visit } from "./actions"
import { SectionTitle } from "./Cards"
import { formatDateTime, t } from "./i18n"
import { sourceName } from "./registries"
import { upstream } from "./registry"
import { scriptCount } from "./RepositoryCards"
import { accent, full, primaryButtonStyle } from "./theme"
import type { LibraryState } from "./useLibrary"

type Sources = LibraryState["sources"]

async function editSource(sources: Sources, original?: string) {
  const title = t(original ? "editSource" : "addSource")
  const input = await Dialog.prompt({
    title,
    defaultValue: original,
    message: t("sourcePrompt"),
    keyboardType: "URL",
    placeholder: "https://example.com/registry.json",
    cancelLabel: t("cancel"),
    confirmLabel: t(original ? "saveSource" : "addSource"),
  })
  if (input == null) return
  const failure = await sources.setAddress(input, original)
  if (failure) await Dialog.alert({ title, message: t(failure) })
}

function SourceCard({ row, sources }: { row: Sources["rows"][number]; sources: Sources }) {
  const { url, data, enabled, loading, failed } = row
  const builtIn = url === upstream
  const name = sourceName(url)
  const address = url.split("?")[0]
  const title = data?.name?.trim()
  const stats = data
    ? [
        scriptCount(data.scripts.length),
        data.version != null ? t("version") + " " + data.version : null,
        data.generatedAt ? formatDateTime(data.generatedAt) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null

  function change(value: boolean | null) {
    if (!sources.change(url, value)) void Dialog.alert(t("saveFailed"))
  }

  async function remove() {
    const confirmed = await Dialog.confirm({
      title: t("removeSource"),
      message: address + "\n\n" + t("removeSourceHint"),
      confirmLabel: t("removeSource"),
      cancelLabel: t("cancel"),
    })
    if (confirmed) change(null)
  }

  return (
    <Group>
      <Toggle value={enabled} onChanged={change} toggleStyle="switch" accessibilityLabel={name}>
        <HStack spacing={8} frame={full}>
          <Image systemName={builtIn ? "books.vertical.fill" : "globe"} foregroundStyle={accent} />
          <Text font="headline" lineLimit={2}>
            {name}
          </Text>
        </HStack>
      </Toggle>
      {builtIn ? (
        <HStack spacing={5} foregroundStyle="secondaryLabel">
          <Image systemName="lock.fill" font="caption2" />
          <Text font="caption">{t("builtInSource")}</Text>
        </HStack>
      ) : (
        <Text font="caption" foregroundStyle="secondaryLabel" textSelection lineLimit={3}>
          {title && title !== name ? title + "\n" + address : address}
        </Text>
      )}
      {!enabled ? (
        <Text font="footnote" foregroundStyle="secondaryLabel">
          {t("sourceDisabled")}
        </Text>
      ) : null}
      {stats ? (
        <Text font="footnote" foregroundStyle="secondaryLabel">
          {stats}
        </Text>
      ) : null}
      {failed ? (
        <Text font="footnote" foregroundStyle="systemOrange">
          {t(data ? "sourceStale" : "loadFailedTitle")}
        </Text>
      ) : null}
      <Divider />
      <HStack spacing={8} frame={full}>
        <Button
          buttonStyle="plain"
          foregroundStyle={accent}
          action={visit(builtIn ? "https://github.com/ScriptingApp/scripts/tree/registry" : url)}
        >
          <HStack spacing={5} frame={{ minHeight: 38 }}>
            <Text font="subheadline">{t("openIndex")}</Text>
            <Image systemName="arrow.up.right" font="caption" />
          </HStack>
        </Button>
        <Spacer minLength={0} />
        {loading ? <ProgressView /> : null}
        {!builtIn && !sources.checking ? (
          <Button
            buttonStyle="plain"
            action={() => void editSource(sources, url)}
            accessibilityLabel={t("editSource") + " " + name}
          >
            <Image systemName="pencil" foregroundStyle={accent} frame={{ width: 44, height: 44 }} />
          </Button>
        ) : null}
        {!builtIn ? (
          <Button buttonStyle="plain" action={remove} accessibilityLabel={t("removeSource") + " " + name}>
            <Image systemName="trash" foregroundStyle="systemRed" frame={{ width: 44, height: 44 }} />
          </Button>
        ) : null}
      </HStack>
    </Group>
  )
}

export function RegistrySettings({ library }: { library: LibraryState }) {
  const { sources, registry, busy, onRefresh } = library
  const { rows, checking } = sources
  const total = registry?.scripts.length || 0
  const official = registry?.scripts.filter((e) => e.trust === "official").length || 0
  return (
    <VStack alignment="leading" spacing={12} frame={full}>
      <SectionTitle title={t("registry")} />
      {rows.map((row) => (
        <SourceCard key={row.url} row={row} sources={sources} />
      ))}
      {rows.some((row) => row.enabled) ? (
        <Group>
          {registry ? (
            <Fact
              label={t("listed", { count: total })}
              value={
                t("officialTab") + " " + official + "  ·  " + t("communityTab") + " " + (total - official)
              }
            />
          ) : null}
          {busy ? (
            <ProgressView />
          ) : (
            <Button
              title={t("refresh")}
              systemImage="arrow.clockwise"
              buttonStyle="plain"
              foregroundStyle={accent}
              action={onRefresh}
            />
          )}
        </Group>
      ) : (
        <Text font="footnote" foregroundStyle="secondaryLabel">
          {t("noSourcesHint")}
        </Text>
      )}
      <Text font="caption" foregroundStyle="secondaryLabel">
        {t("thirdPartyHint")}
      </Text>
      <Button
        buttonStyle={primaryButtonStyle}
        buttonBorderShape="capsule"
        controlSize="large"
        disabled={checking}
        action={() => void editSource(sources)}
      >
        <HStack spacing={7} frame={{ maxWidth: "infinity", minHeight: 32 }}>
          {checking ? <ProgressView /> : <Image systemName="plus" />}
          <Text fontWeight="semibold">{t(checking ? "checkingSource" : "addSource")}</Text>
        </HStack>
      </Button>
    </VStack>
  )
}
