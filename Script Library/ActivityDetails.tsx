import {
  Button,
  Circle,
  Divider,
  HStack,
  Image,
  Markdown,
  Spacer,
  Text,
  VStack,
  ZStack,
  useState,
  type VStackProps,
} from "scripting"
import { formatDateTime, formatSize, t, type StringKey, type Lang } from "./i18n"
import { accessSummary, capabilityInfo, permissionInfo } from "./labels"
import type { RegistryEntry } from "./registry"
import { copyToPasteboard, visit } from "./actions"
import { isGitee, repository } from "./releases"
import { HistoryButton } from "./HistoryButton"
import { ReadmeButton } from "./ReadmeSheet"
import { SectionTitle } from "./Cards"
import { useDetailColors } from "./detailTheme"
import { full, panel, warning, warm, roundedShape } from "./theme"
import type { useInstallLinks } from "./useInstallLinks"

export type Links = ReturnType<typeof useInstallLinks>
type EntryProps = { entry: RegistryEntry }
export const version = (e: RegistryEntry) => (e.versionSource !== "fallback" && e.version) || t("undeclared")
export const packageSize = (e: RegistryEntry) => formatSize(e.packageSize || e.package?.size)
const repositoryLink = (value?: string) =>
  value && /^https:\/\/(?:github|gitee)\.com\//i.test(value) ? value : undefined
export function source(e: RegistryEntry) {
  const url = repositoryLink(e.sourceUrl)
  if (url) return url
  const repo = repository(e)
  return repo ? "https://github.com/" + repo : undefined
}
export function methodLabel(links: Links) {
  const labels = {
    directory: "installDirectory",
    checking: "installChecking",
    release: "installRelease",
    package: "installPackage",
  } as const
  return links.method ? t(labels[links.method]) : t("noInstallUrl")
}

export function Group({ children }: { children: VStackProps["children"] }) {
  return (
    <VStack alignment="leading" spacing={13} padding={16} frame={full} background={panel()}>
      {children}
    </VStack>
  )
}
export function Fact({ label, value, copy }: { label: string; value?: string; copy?: boolean }) {
  const [expand, setExpand] = useState(false)
  if (!value) return null
  if (copy && value.length > 30)
    return (
      <VStack spacing={6} alignment="leading">
        <HStack spacing={8} frame={full}>
          <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={2}>
            {label}
          </Text>
          <Spacer minLength={1} />
          <Button buttonStyle="plain" action={() => setExpand(!expand)} accessibilityLabel={value}>
            <Text font="footnote" lineLimit={1} minScaleFactor={0.7}>
              {value.slice(0, 8) + "…" + value.slice(-6)}
            </Text>
          </Button>
          <Copy key={value} value={value} />
        </HStack>
        {expand ? (
          <Text textSelection font="footnote" foregroundStyle="secondaryLabel">
            {value}
          </Text>
        ) : null}
      </VStack>
    )
  return (
    <HStack spacing={10} frame={full}>
      <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={2} minScaleFactor={0.84}>
        {label}
      </Text>
      <Spacer minLength={2} />
      <Text font="subheadline" fontWeight="medium" multilineTextAlignment="trailing" textSelection>
        {value}
      </Text>
      {copy ? <Copy key={value} value={value} /> : null}
    </HStack>
  )
}

function Copy({ value }: { value: string }) {
  const { accent } = useDetailColors()
  const [copied, setCopied] = useState(false)
  return (
    <Button
      action={async () => {
        await copyToPasteboard(value)
        setCopied(true)
      }}
      buttonStyle="plain"
      accessibilityLabel={t(copied ? "copied" : "copy")}
    >
      <Image
        systemName={copied ? "checkmark" : "doc.on.doc"}
        foregroundStyle={accent}
        frame={{ width: 24, height: 30 }}
      />
    </Button>
  )
}
export function HistoryLinks({ entry: e }: EntryProps) {
  const url = repositoryLink(e.lastCommitUrl)
  if (!url && !e.readmeUrl) return null
  return (
    <HStack spacing={10} frame={{ height: 44 }}>
      {e.readmeUrl ? <ReadmeButton entry={e} /> : null}
      {url ? <HistoryButton title={t("viewCommit")} symbol="arrow.up.right" action={visit(url)} /> : null}
    </HStack>
  )
}

function number(v?: number) {
  return v?.toLocaleString() ?? "—"
}
function Metric({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  const { accent } = useDetailColors()
  return (
    <VStack spacing={6} frame={{ minWidth: 0, maxWidth: "infinity" }}>
      <Text
        font={18}
        fontWeight="bold"
        lineLimit={1}
        minScaleFactor={0.65}
        foregroundStyle={highlight ? accent : "label"}
      >
        {value}
      </Text>
      <Text
        font="caption"
        foregroundStyle="secondaryLabel"
        lineLimit={2}
        minScaleFactor={0.75}
        multilineTextAlignment="center"
      >
        {label}
      </Text>
    </VStack>
  )
}
export function DownloadFacts({ entry: e, asOf }: EntryProps & { asOf?: string }) {
  const { accent, selected } = useDetailColors()
  const [note, showNote] = useState(false)
  const total = e.totalDownloadCount,
    peak = e.peakDownloadCount
  const share =
    typeof total === "number" && total > 0 && peak != null && peak >= 0 && peak <= total ? peak / total : null
  const registryDate = e.registryOrigin ? e.registryOrigin.generatedAt : asOf
  const days = (Date.parse(registryDate || "") - Date.parse(e.downloadTrackedSince || "")) / 86400000
  const any = [total, peak, e.downloadCount, e.downloadCount7d, e.downloadCount30d].some((v) => v != null)
  return (
    <VStack alignment="leading" spacing={10}>
      <HStack>
        <Text font="title3" fontWeight="bold">
          {t("shortStats")}
        </Text>
        <Spacer />
        <Button action={() => showNote(!note)} buttonStyle="plain" accessibilityLabel={t("moreInfo")}>
          <Image
            systemName={note ? "info.circle.fill" : "info.circle"}
            frame={{ width: 32, height: 32 }}
            foregroundStyle={accent}
          />
        </Button>
      </HStack>
      {any ? (
        <Group>
          <HStack spacing={8}>
            <VStack alignment="leading" spacing={7} frame={full}>
              <Text font="subheadline" foregroundStyle="secondaryLabel">
                {t("totalDownloads")}
              </Text>
              <Text font={34} fontWeight="bold" lineLimit={1} minScaleFactor={0.6}>
                {number(total)}
              </Text>
              <HStack spacing={5}>
                <Circle fill={accent} frame={{ width: 8, height: 8 }} />
                <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
                  {t("featuredPeak")}
                </Text>
                <Text font="subheadline" fontWeight="semibold" lineLimit={1}>
                  {number(peak)}
                </Text>
              </HStack>
            </VStack>
            {share != null ? (
              <ZStack frame={{ width: 94, height: 94 }} padding={5}>
                <Circle stroke={{ shapeStyle: selected, strokeStyle: { lineWidth: 9 } }} />
                {share > 0 ? (
                  <Circle
                    trim={{ from: 0, to: share }}
                    stroke={{ shapeStyle: accent, strokeStyle: { lineWidth: 9, lineCap: "round" } }}
                    rotationEffect={-90}
                  />
                ) : null}
                <VStack spacing={2} frame={{ width: 71 }}>
                  <Text font={17} fontWeight="bold" lineLimit={1} minScaleFactor={0.75}>
                    {(share * 100).toFixed(1) + "%"}
                  </Text>
                  <Text font={10} foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.7}>
                    {t("peakRatio")}
                  </Text>
                </VStack>
              </ZStack>
            ) : null}
          </HStack>
          <Divider />
          <HStack spacing={5}>
            <Metric label={t("featuredCurrent")} value={number(e.downloadCount)} />
            <Metric label={t("lastWeek")} value={number(e.downloadCount7d)} highlight />
            <Metric label={t("lastMonth")} value={number(e.downloadCount30d)} />
          </HStack>
        </Group>
      ) : (
        <Text foregroundStyle="secondaryLabel">{t("noData")}</Text>
      )}
      {e.downloadTrackedSince ? (
        <Text font="caption" foregroundStyle="secondaryLabel">
          {[
            t("trackingSince") + " · " + formatDateTime(e.downloadTrackedSince),
            days < 7 ? t("incompleteWeek") : days < 30 ? t("incompleteMonth") : "",
          ]
            .filter(Boolean)
            .join("  ·  ")}
        </Text>
      ) : null}
      {note ? (
        <Text font="footnote" foregroundStyle="secondaryLabel">
          {t("downloadNote")}
        </Text>
      ) : null}
    </VStack>
  )
}

function timeline(e: RegistryEntry) {
  const items: { label: StringKey; stamp: string; detail?: string }[] = []
  function add(label: StringKey, stamp?: string, detail?: string) {
    if (stamp && Number.isFinite(Date.parse(stamp))) items.push({ label, stamp, detail })
  }
  add(
    "versionDate",
    e.versionUpdatedAt,
    e.previousVersion && e.versionSource !== "fallback" ? e.previousVersion + " → " + version(e) : undefined,
  )
  add("releaseDate", e.releasePublishedAt, e.releaseTag)
  add(
    e.updatedAtSource === "commit" ? "commitDate" : e.updatedAtSource === "observed" ? "observed" : "updated",
    e.updatedAt,
    e.lastCommitSha?.slice(0, 8),
  )
  if (e.metadataUpdatedAt !== e.addedAt) add("metadataDate", e.metadataUpdatedAt)
  add("accessUpdates", e.accessChangedAt, accessSummary(e))
  add("installDate", e.installChangedAt)
  if (
    e.changeDetectedAt &&
    ![
      e.updatedAt,
      e.addedAt,
      e.versionUpdatedAt,
      e.metadataUpdatedAt,
      e.accessChangedAt,
      e.installChangedAt,
    ].includes(e.changeDetectedAt)
  )
    add("observed", e.changeDetectedAt)
  add("firstSeen", e.addedAt)
  return items.sort((a, b) => Date.parse(b.stamp) - Date.parse(a.stamp))
}
export function Timeline({ entry: e }: EntryProps) {
  const { accent } = useDetailColors()
  const items = timeline(e),
    url = repositoryLink(e.lastCommitUrl)
  return (
    <VStack alignment="leading" spacing={9}>
      <SectionTitle
        actionColor={accent}
        title={t("history")}
        action={url ? visit(url) : undefined}
        label={t("viewCommit")}
      />
      <Group>
        {items.length ? (
          items.map((item, i) => (
            <HStack key={item.label} alignment="top" spacing={10}>
              <Circle
                fill={i === 0 ? accent : "tertiaryLabel"}
                frame={{ width: 9, height: 9 }}
                padding={{ top: 5 }}
              />
              <VStack alignment="leading" spacing={5} frame={full}>
                <HStack alignment="top">
                  <Text font="subheadline" fontWeight="semibold">
                    {t(item.label)}
                  </Text>
                  <Spacer minLength={3} />
                  <Text font="caption" foregroundStyle="secondaryLabel" multilineTextAlignment="trailing">
                    {formatDateTime(item.stamp)}
                  </Text>
                </HStack>
                {item.detail ? (
                  <Text font="footnote" foregroundStyle="secondaryLabel" textSelection>
                    {item.detail}
                  </Text>
                ) : null}
              </VStack>
            </HStack>
          ))
        ) : (
          <Text foregroundStyle="secondaryLabel">{t("noData")}</Text>
        )}
      </Group>
    </VStack>
  )
}
// Keep complete Markdown lines from the first section. A long opening paragraph
// uses native line truncation so links and inline formatting are never cut in half.
function notesExcerpt(markdown: string) {
  const maxLength = 180
  const lines = markdown.split("\n")
  if (markdown.length <= maxLength && lines.length <= 4) return markdown
  let length = 0
  let body = 0
  let visible = 0
  for (const [index, line] of lines.entries()) {
    length += line.length + (index ? 1 : 0)
    const text = line.trim()
    if (!text) continue
    const heading = /^#{1,6}\s/.test(text)
    const nextSection = heading && body > 0
    if (length > maxLength || visible === 5 || body === 3 || nextSection || /^(```|~~~)/.test(text)) {
      return body ? lines.slice(0, index).join("\n").trimEnd() : null
    }
    visible++
    if (!heading) body++
  }
  return markdown
}

function RecentNotes({ notes }: { notes: string }) {
  const { accent } = useDetailColors()
  const [expanded, setExpanded] = useState(false)
  const markdown = notes.replace(/^(#{1,6})(?=[\u3400-\u9fff])/, "$1 ")
  const excerpt = notesExcerpt(markdown)
  const content = expanded ? markdown : excerpt
  return (
    <>
      {content ? (
        <Markdown
          content={content}
          theme="basic"
          background="clear"
          frame={full}
          useDefaultHighlighterTheme
          textSelection
        />
      ) : (
        <Text attributedString={markdown} lineLimit={4} frame={full} textSelection />
      )}
      {excerpt !== markdown ? (
        <Button
          buttonStyle="plain"
          action={() => void withAnimation(Animation.easeOut(0.2), () => setExpanded((value) => !value))}
        >
          <HStack
            spacing={5}
            foregroundStyle={accent}
            frame={{ maxWidth: "infinity", minHeight: 44 }}
            contentShape="rect"
          >
            <Text font="subheadline" fontWeight="medium">
              {t(expanded ? "collapseNotes" : "expandNotes")}
            </Text>
            <Image systemName={expanded ? "chevron.up" : "chevron.down"} font="caption" />
          </HStack>
        </Button>
      ) : null}
    </>
  )
}

export function Recent({ entry: e }: EntryProps) {
  const { accent } = useDetailColors()
  const log = repositoryLink(e.changelogUrl),
    notes = e.changelog?.trim() || e.releaseNotes?.trim()
  const label =
    e.changeType && e.changeType !== "version"
      ? t(e.changeType)
      : e.versionUpdatedAt
        ? t("versionUpdates")
        : t("updated")
  return (
    <VStack alignment="leading" spacing={9}>
      <SectionTitle
        actionColor={accent}
        title={t("latestChanges")}
        action={log ? visit(log) : undefined}
        label={t("changelog")}
      />
      <Group>
        <HStack>
          <Image systemName="arrow.up.circle.fill" foregroundStyle={accent} />
          <Text font="headline">
            {e.previousVersion && e.versionSource !== "fallback"
              ? e.previousVersion + " → " + version(e)
              : label}
          </Text>
          <Spacer minLength={0} />
          <Text font="caption" foregroundStyle="secondaryLabel">
            {formatDateTime(e.versionUpdatedAt || e.updatedAt).slice(0, 10)}
          </Text>
        </HStack>
        {e.previousVersion && e.changeType ? (
          <Text font="caption" foregroundStyle={accent}>
            {label}
          </Text>
        ) : null}
        {notes ? <RecentNotes notes={notes} /> : null}
        {e.lastCommitMessage && e.lastCommitMessage !== notes ? (
          <Text font="footnote" foregroundStyle="secondaryLabel" textSelection>
            {e.lastCommitMessage}
          </Text>
        ) : null}
        {e.changes?.authorChanged ? <Text foregroundStyle={warning}>{t("authorChanged")}</Text> : null}
      </Group>
    </VStack>
  )
}

export function Access({ entry: e, lang, compact }: EntryProps & { lang: Lang; compact?: () => void }) {
  const { accent, selected } = useDetailColors()
  const changes = accessSummary(e)
  const url = compact ? undefined : source(e)
  const groups = [
    { key: "declared", items: e.permissions, resolve: permissionInfo },
    { key: "capabilities", items: e.capabilities, resolve: capabilityInfo },
  ] as const
  return (
    <VStack alignment="leading" spacing={13}>
      {compact ? (
        <SectionTitle actionColor={accent} title={t("accessTitle")} action={compact} label={t("moreInfo")} />
      ) : null}
      {groups.map(({ key, items, resolve }) => (
        <VStack key={key} alignment="leading" spacing={9}>
          {!compact ? <SectionTitle title={t(key) + "  ·  " + (items?.length || 0)} /> : null}
          <Group>
            {items?.length ? (
              items.map((id) => {
                const info = resolve(id, lang)
                return (
                  <HStack key={id} spacing={12}>
                    <Image
                      systemName={info.symbol}
                      font={18}
                      foregroundStyle={key === "declared" ? warning : accent}
                      frame={{ width: 38, height: 38 }}
                      background={{ style: key === "declared" ? warm : selected, shape: roundedShape(11) }}
                    />
                    <VStack alignment="leading" spacing={3} frame={full}>
                      <Text font="headline">{info.label}</Text>
                      {id === "home_screen" || id === "fileSystem" ? (
                        <Text font="caption" foregroundStyle="secondaryLabel">
                          {t(id === "fileSystem" ? "fileHint" : "homeHint")}
                        </Text>
                      ) : null}
                    </VStack>
                    {compact ? (
                      <Text font="caption" foregroundStyle="secondaryLabel">
                        {t(key === "declared" ? "permissions" : "capabilities")}
                      </Text>
                    ) : null}
                  </HStack>
                )
              })
            ) : (
              <Text font="subheadline" foregroundStyle="secondaryLabel">
                {(compact ? t(key) + " · " : "") + t("undeclared")}
              </Text>
            )}
            {key === "declared" ? (
              <Text font="caption" foregroundStyle="secondaryLabel">
                {t("accessNote")}
              </Text>
            ) : null}
          </Group>
        </VStack>
      ))}
      {changes ? (
        <VStack
          alignment="leading"
          spacing={6}
          padding={14}
          frame={full}
          background={{ style: warm, shape: roundedShape(17) }}
        >
          <Text font="subheadline" foregroundStyle={warning}>
            {t("accessUpdates") + " · " + formatDateTime(e.accessChangedAt)}
          </Text>
          <Text textSelection font="footnote">
            {changes}
          </Text>
        </VStack>
      ) : null}
      {!compact ? (
        <>
          <SectionTitle title={t("compatibility")} />
          <Group>
            <Fact label={t("platforms")} value={e.platforms?.join(", ") || t("undeclared")} />
            <Fact label={t("minOS")} value={e.minOSVersion || t("undeclared")} />
            <Fact label="Scripting" value={e.minScriptingVersion} />
            <Fact label={t("dependencies")} value={e.dependencies?.join(", ") || t("undeclared")} />
            <Fact label={t("languages")} value={e.languages?.join(", ")} />
          </Group>
          {url ? (
            <HistoryButton symbol="arrow.up.right.square" title={t("openSource")} action={visit(url)} />
          ) : null}
        </>
      ) : null}
    </VStack>
  )
}

export function Source({ entry: e, links }: EntryProps & { links: Links }) {
  const { accent } = useDetailColors()
  const [show, setShow] = useState(false)
  const url = source(e),
    repo = repository(e)
  return (
    <VStack alignment="leading" spacing={12}>
      <SectionTitle
        actionColor={accent}
        title={t("repository")}
        label={t("openGit", { platform: isGitee(e) ? "Gitee" : "GitHub" })}
        action={url ? visit(url) : undefined}
      />
      <Group>
        <Text font="headline" textSelection>
          {repo || url || "—"}
        </Text>
        {e.path ? (
          <Text font="footnote" textSelection foregroundStyle="secondaryLabel">
            {[e.ref, e.path].filter(Boolean).join("  /  ")}
          </Text>
        ) : null}
        <Divider />
        <HStack spacing={4}>
          <Metric label={t("starCount")} value={number(e.repoStars)} />
          <Metric label={t("files")} value={number(e.fileCount)} />
          <Metric label={t("sourceSize")} value={formatSize(e.sourceSize) || "—"} />
          <Metric label={t("license")} value={e.license || "—"} />
        </HStack>
        <Fact
          label={t("author")}
          value={[e.author?.name, e.author?.github && "@" + e.author.github].filter(Boolean).join(" · ")}
        />
        <Fact label={t("registry")} value={e.registryOrigin?.name} />
        <Fact label={t("tags")} value={e.tags?.join(" · ")} />
      </Group>
      <SectionTitle title={t("installInfoSection")} />
      <Group>
        <Fact label={t("installation")} value={methodLabel(links)} />
        <Fact label="Release" value={e.releaseTag} />
        <Fact label={t("packageSize")} value={packageSize(e)} />
        {links.copied ? (
          <Text font="caption" foregroundStyle={accent}>
            {t("copied")}
          </Text>
        ) : null}
        {links.resource && links.method !== "checking" ? (
          <>
            <Divider />
            <Button
              title={t("copyInstallResource")}
              systemImage="shippingbox"
              buttonStyle="borderless"
              action={links.copyResource}
            />
            {links.scheme ? (
              <Button
                title={t("copyInstallScheme")}
                systemImage="link"
                buttonStyle="borderless"
                action={links.copyScheme}
              />
            ) : null}
            <Button
              title={t("links")}
              systemImage={show ? "chevron.up" : "chevron.down"}
              buttonStyle="borderless"
              action={() => setShow(!show)}
            />
            {show ? (
              <Text font="footnote" foregroundStyle="secondaryLabel" textSelection>
                {[links.resource, links.scheme].filter(Boolean).join("\n\n")}
              </Text>
            ) : null}
          </>
        ) : null}
      </Group>
      <SectionTitle title={t("integrity")} />
      <Group>
        <Fact label={t("slug")} value={e.id || e.slug} copy />
        {e.id ? <Fact label="Slug" value={e.slug} copy /> : null}
        <Fact label={t("packageHash")} value={e.packageSha256 || e.package?.sha256} copy />
        <Fact label={t("sourceHash")} value={e.sha256} copy />
        <Fact label="Commit" value={e.lastCommitSha || e.commitSha} copy />
      </Group>
    </VStack>
  )
}
