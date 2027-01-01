import { Button, HStack, Image, Spacer, Text, VStack, ZStack, useMemo } from "scripting"
import { visit } from "./actions"
import { tintedCard } from "./Cards"
import { artworkColor, DetailColors, detailTheme } from "./detailTheme"
import { HistoryButton } from "./HistoryButton"
import { formatDateTime, t } from "./i18n"
import type { CommunityRepo, Directory } from "./repositories"
import { accent, full, palette, parseIconColor } from "./theme"
import { avatars, useThumbnail } from "./thumbnails"
import { zoomSource, type ZoomSource } from "./zoom"

const fallbackTints = ["#5856D6", "#2678BF", "#008C91", "#A85A97", "#BF6D41", "#6175B8"]
const rim = { style: { light: "#FFFFFF", dark: "#282936" }, shape: "circle" } as const

function avatarTint(owner: string, image?: UIImage | null) {
  const primary = image && artworkColor(image)
  if (primary) {
    const rgb = parseIconColor(primary)
    if (Math.max(...rgb) - Math.min(...rgb) >= 24) return primary
    // Give monochrome avatars a slate tint that stays visible on both backgrounds.
    return rgb[0] < 128 ? "#596683" : "#8295B1"
  }
  let hash = 0
  for (const char of owner.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return fallbackTints[hash % fallbackTints.length]
}

function useAvatar(repo: CommunityRepo, size: number) {
  const { image, onAppear } = useThumbnail(avatars, repo.avatar)
  const color = useMemo(() => avatarTint(repo.owner, image), [repo.owner, image])
  const frame = { width: size, height: size }
  const avatar = (
    <ZStack
      onAppear={onAppear}
      frame={frame}
      clipShape="circle"
      padding={2}
      background={rim}
      accessibilityHidden
    >
      {image ? (
        <Image image={image} resizable scaleToFill frame={frame} clipShape="circle" />
      ) : (
        <Text
          font={Math.round(size * 0.45)}
          fontWeight="bold"
          foregroundStyle="white"
          frame={frame}
          background={{ style: palette(color).dark, shape: "circle" }}
        >
          {repo.owner.charAt(0).toUpperCase()}
        </Text>
      )}
    </ZStack>
  )
  return { avatar, color }
}

function Face({ repo }: { repo: CommunityRepo }) {
  return useAvatar(repo, 27).avatar
}

export function scriptCount(count: number) {
  return t(count === 1 ? "scriptSingle" : "listed", { count })
}
export function repoCount(count: number) {
  return t(count === 1 ? "repoSingle" : "repoCount", { count })
}

export function CommunityBanner({
  directory,
  namespace,
  open,
}: {
  directory: Directory
  namespace?: NamespaceID
  open: (zoom?: ZoomSource) => void
}) {
  const source = zoomSource(namespace, "community/repositories")
  const summary = repoCount(directory.all.length) + " · " + scriptCount(directory.scripts)
  const extra = directory.owners - directory.featured.length
  return (
    <Button
      buttonStyle="plain"
      action={() => open(source)}
      matchedTransitionSource={source}
      accessibilityLabel={[t("communityBanner"), summary, t("communityHint"), t("browseRepos")].join(" · ")}
    >
      <VStack
        alignment="leading"
        spacing={8}
        padding={16}
        frame={full}
        {...tintedCard("#7864EF")}
        contentShape="rect"
      >
        <HStack spacing={8} frame={full}>
          <Text font="headline" foregroundStyle={accent} lineLimit={2} minScaleFactor={0.8}>
            {t("communityBanner")}
          </Text>
          <Spacer minLength={0} />
          <HStack spacing={-8} accessibilityHidden>
            {directory.featured.map((repo) => (
              <Face key={repo.key} repo={repo} />
            ))}
            {extra > 0 ? (
              <Text
                font={11}
                fontWeight="semibold"
                foregroundStyle={accent}
                lineLimit={1}
                minScaleFactor={0.7}
                frame={{ width: 31, height: 31 }}
                background={rim}
              >
                {"+" + extra}
              </Text>
            ) : null}
          </HStack>
        </HStack>
        <Text font="subheadline" fontWeight="semibold">
          {summary}
        </Text>
        <Text font="footnote" foregroundStyle="secondaryLabel">
          {t("communityHint")}
        </Text>
        <HStack spacing={6} foregroundStyle={accent} padding={{ top: 4 }}>
          <Image systemName="books.vertical" font={14} />
          <Text font="subheadline" fontWeight="semibold">
            {t("browseRepos")}
          </Text>
          <Spacer />
          <Image systemName="chevron.right" font={13} />
        </HStack>
      </VStack>
    </Button>
  )
}

function stats(repo: CommunityRepo) {
  return [
    { symbol: "star.fill", title: t("starCount"), value: repo.stars?.toLocaleString() ?? "—" },
    { symbol: "arrow.triangle.branch", title: t("forkCount"), value: repo.forks?.toLocaleString() ?? "—" },
    { symbol: "doc.text.fill", title: t("scriptPlural"), value: String(repo.entries.length) },
  ]
}

export function RepositoryRow({
  repo,
  wide,
  namespace,
  open,
  newest,
}: {
  newest: boolean
  repo: CommunityRepo
  wide: boolean
  namespace?: NamespaceID
  open: (key: string, source?: ZoomSource) => void
}) {
  const { avatar, color } = useAvatar(repo, wide ? 52 : 44)
  const zoom = zoomSource(namespace, "repo/" + repo.key)
  const stamp = formatDateTime(newest ? repo.added : repo.updated).slice(0, 10)
  const date = stamp === "—" ? "" : t(newest ? "rowAdded" : "rowUpdated") + " " + stamp
  const metrics = stats(repo)
  const label = [
    repo.owner,
    repo.name,
    repo.description,
    ...metrics.map((m) => m.value + " " + m.title),
    date,
  ]
    .filter(Boolean)
    .join(" · ")
  const info = (
    <HStack spacing={14}>
      {metrics.map((m, i) => (
        <HStack key={m.symbol} spacing={5}>
          <Image
            systemName={m.symbol}
            font={12}
            foregroundStyle={i === 0 ? "systemOrange" : "secondaryLabel"}
          />
          <Text font="subheadline" fontWeight="semibold" lineLimit={1} minScaleFactor={0.75}>
            {i === 2 ? scriptCount(repo.entries.length) : m.value}
          </Text>
        </HStack>
      ))}
    </HStack>
  )
  return (
    <Button
      buttonStyle="plain"
      matchedTransitionSource={zoom}
      accessibilityLabel={label}
      action={() => open(repo.key, zoom)}
    >
      <VStack
        alignment="leading"
        spacing={10}
        padding={14}
        frame={full}
        {...tintedCard(color)}
        contentShape="rect"
      >
        <HStack spacing={12} frame={full}>
          {avatar}
          <VStack spacing={4} alignment="leading" frame={full}>
            <Text font="headline" lineLimit={1} minScaleFactor={0.78}>
              {repo.owner}
            </Text>
            <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.78}>
              {repo.name}
            </Text>
            {wide && repo.description ? (
              <Text font="footnote" lineLimit={2} foregroundStyle="secondaryLabel">
                {repo.description}
              </Text>
            ) : null}
          </VStack>
          {wide ? (
            <VStack spacing={7} alignment="trailing">
              {info}
              {date ? (
                <Text font="caption" foregroundStyle="secondaryLabel">
                  {date}
                </Text>
              ) : null}
            </VStack>
          ) : null}
          <Image systemName="chevron.right" font={13} foregroundStyle="secondaryLabel" />
        </HStack>
        {!wide ? (
          <>
            {repo.description ? (
              <Text font="subheadline" lineLimit={2} foregroundStyle="secondaryLabel">
                {repo.description}
              </Text>
            ) : null}
            {info}
            {date ? (
              <Text font="caption" foregroundStyle="secondaryLabel">
                {date}
              </Text>
            ) : null}
          </>
        ) : null}
      </VStack>
    </Button>
  )
}

export function RepositoryHeader({ repo, wide }: { repo: CommunityRepo; wide: boolean }) {
  const { avatar, color } = useAvatar(repo, wide ? 76 : 68)
  const theme = useMemo(() => detailTheme(color), [color])
  const identity = (
    <VStack spacing={5} alignment={wide ? "leading" : "center"}>
      <Text font="title2" fontWeight="bold" lineLimit={2} minScaleFactor={0.75}>
        {repo.owner}
      </Text>
      <Text font="headline" foregroundStyle={theme.accent} lineLimit={2} minScaleFactor={0.75}>
        {repo.name}
      </Text>
      {repo.description ? (
        <Text
          font="subheadline"
          multilineTextAlignment={wide ? "leading" : "center"}
          foregroundStyle="secondaryLabel"
        >
          {repo.description}
        </Text>
      ) : null}
    </VStack>
  )
  const metrics = (
    <HStack spacing={4}>
      {stats(repo).map((m) => (
        <VStack key={m.symbol} spacing={3} frame={{ maxWidth: "infinity" }}>
          <Text font="title3" fontWeight="bold" lineLimit={1} minScaleFactor={0.75}>
            {m.value}
          </Text>
          <Text font="caption" foregroundStyle="secondaryLabel">
            {m.title}
          </Text>
        </VStack>
      ))}
    </HStack>
  )
  const actions = (
    <DetailColors.Provider value={theme}>
      <HStack spacing={10} frame={{ maxWidth: 420, minHeight: 44, maxHeight: 44 }}>
        <HistoryButton title={t("openRepo")} symbol="arrow.up.right" action={visit(repo.url)} />
        <HistoryButton title={t("ownerProfile")} symbol="person" action={visit(repo.profileUrl)} />
      </HStack>
    </DetailColors.Provider>
  )
  return (
    <VStack spacing={16} padding={16} frame={{ maxWidth: "infinity" }} {...tintedCard(color)}>
      {wide ? (
        <HStack spacing={16} frame={full}>
          {avatar}
          <VStack alignment="leading" frame={full}>
            {identity}
          </VStack>
          <VStack spacing={14} frame={{ width: 286 }}>
            {metrics}
            {actions}
          </VStack>
        </HStack>
      ) : (
        <>
          {avatar}
          {identity}
          {metrics}
          {actions}
        </>
      )}
    </VStack>
  )
}
