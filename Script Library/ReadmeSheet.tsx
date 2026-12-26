import {
  Button, EmptyView, Image, LazyHStack, Markdown, NavigationStack, ProgressView,
  ScrollView, Text, VStack, fetch, useEffect, useState,
} from "scripting"
import { currentLanguage, t } from "./i18n"
import { isMac } from "./platform"
import { HistoryButton } from "./HistoryButton"
import { createReadmeLoader, type ReadmeBlock, type ReadmeImage } from "./readme"
import { displayName, type RegistryEntry } from "./registry"

const loadReadme = createReadmeLoader(async url => {
  const response = await fetch(url, {
    timeout: 10,
    headers: {
      Accept: url.startsWith("https://api.github.com/") ? "application/vnd.github.raw+json" : "text/plain",
      "Cache-Control": "no-cache",
    },
    handleRedirect: async request => /^https:\/\/(?:raw\.githubusercontent\.com|api\.github\.com)\//.test(request.url) ? request : null,
  })
  if (!response.ok || response.headers.get("content-type")?.includes("text/html") ||
      Number(response.headers.get("content-length")) > 512 * 1024) throw new Error("README unavailable")
  return response.text()
})

function Screenshot({ item }: { item: ReadmeImage }) {
  const [failed, setFailed] = useState(false)
  const width = isMac ? 220 : 190
  return (
    <VStack alignment="leading" spacing={8} frame={{ width }}>
      {item.title ? <Text font="subheadline" fontWeight="semibold">{item.title}</Text> : null}
      {failed ? <Image systemName="photo" foregroundStyle="secondaryLabel" accessibilityLabel={item.title} /> :
        <Image imageUrl={item.url} resizable scaleToFit frame={{ width, height: width * 2.15 }}
          placeholder={<ProgressView />} accessibilityLabel={item.title} onError={() => setFailed(true)} />}
      {item.caption ? <Text font="caption" foregroundStyle="secondaryLabel">{item.caption}</Text> : null}
    </VStack>
  )
}

function Reader({ entry, close }: { entry: RegistryEntry; close: () => void }) {
  const [attempt, retry] = useState(0)
  const [content, setContent] = useState<ReadmeBlock[] | null>(null)
  useEffect(() => {
    let active = true
    loadReadme(entry).then(
      blocks => { if (active) setContent(blocks) },
      () => { if (active) setContent([]) },
    )
    return () => { active = false }
  }, [entry, attempt])
  return (
    <NavigationStack presentationSizing={isMac ? "fitted" : undefined}>
      <ScrollView
        frame={isMac ? { width: 600, height: 500 } : { maxWidth: "infinity", maxHeight: "infinity" }}
        navigationTitle={displayName(entry, currentLanguage()) + " · README"}
        navigationBarTitleDisplayMode="inline"
        toolbar={{ confirmationAction: <Button title={t("done")} action={close} /> }}
      >
        <VStack alignment="leading" spacing={12} padding={18} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          {content === null ? <ProgressView frame={{ maxWidth: "infinity" }} /> :
            content.length ? content.map((block, index) => "text" in block ? (
              <Markdown key={index} content={block.text} theme="basic" background="clear"
                useDefaultHighlighterTheme textSelection />
            ) : (
              <ScrollView key={index} axes="horizontal" frame={{ maxWidth: "infinity" }}>
                <LazyHStack alignment="top" spacing={16}>
                  {block.images.map((item, position) => <Screenshot key={position} item={item} />)}
                </LazyHStack>
              </ScrollView>
            )) :
              <VStack spacing={12} frame={{ maxWidth: "infinity" }}>
                <Text foregroundStyle="secondaryLabel">{t("readmeFailed")}</Text>
                <Button title={t("retry")} systemImage="arrow.clockwise" action={() => {
                  setContent(null)
                  retry(n => n + 1)
                }} />
              </VStack>}
        </VStack>
      </ScrollView>
    </NavigationStack>
  )
}

export function ReadmeButton({ entry }: { entry: RegistryEntry }) {
  const [open, setOpen] = useState(false)
  return (
    <HistoryButton
      title={t("readme")}
      symbol="book"
      action={() => setOpen(true)}
      sheet={{
        isPresented: open, onChanged: setOpen,
        content: open ? <Reader entry={entry} close={() => setOpen(false)} /> : <EmptyView />,
      }}
    />
  )
}
