import {
  AbortController,
  Button,
  Divider,
  HStack,
  Image,
  NavigationStack,
  ProgressView,
  ScrollView,
  Spacer,
  Text,
  TextField,
  VStack,
  useEffect,
  useRef,
  useState,
} from "scripting"
import { Group } from "./ActivityDetails"
import { copyToPasteboard } from "./actions"
import { t } from "./i18n"
import { isMac } from "./platform"
import { accent, full, PAGE_BACKGROUND, primaryButtonStyle } from "./theme"
import type { LibraryState } from "./useLibrary"

type EditorProps = {
  sources: LibraryState["sources"]
  original?: string
  close: () => void
}

// Native network errors can include the entire signed request URL.
function errorDetail(error: unknown) {
  const { name, domain, code, message, localizedDescription } = (error ?? {}) as Record<string, unknown>
  const description = message || localizedDescription || (typeof error === "string" ? error : undefined)
  const detail = [domain || name, code, description]
    .filter((part) => typeof part === "string" || typeof part === "number")
    .join(" · ")
  return (
    detail
      .replace(/https?:\/\/[^\s"']+/gi, "[URL]")
      .replace(
        /(?:authorization|cookie|bearer|[?&]|(?:signature|token|password|secret|api[_-]?key)\s*[=:]).*/gi,
        "…",
      )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 320) || t("sourceInvalidData")
  )
}

export function RegistryEditor({ sources, original, close }: EditorProps) {
  const [address, setAddress] = useState(original ?? "")
  const [status, setStatus] = useState<"idle" | "busy" | "error" | "saved">("idle")
  const [logs, setLogs] = useState<string[]>([])
  const [copy, setCopy] = useState<"copyLog" | "copied" | "copyLogFailed">("copyLog")
  const active = useRef<AbortController | null>(null)
  const busy = status === "busy"
  const saved = status === "saved"
  const input = address.trim()
  const canSubmit = !busy && !saved && input !== "" && input !== original
  const title = t(original ? "editSource" : "addSource")

  useEffect(() => () => active.current?.abort(), [])

  function dismiss() {
    active.current?.abort()
    close()
  }

  async function submit() {
    if (active.current || !canSubmit) return
    const controller = new AbortController()
    active.current = controller
    const { signal } = controller
    const start = Date.now()
    setStatus("busy")
    setLogs([])
    function log(message: string) {
      if (signal.aborted) return
      setCopy("copyLog")
      const line = "+" + ((Date.now() - start) / 1000).toFixed(2) + "s  " + message
      setLogs((prev) => [line, ...prev])
    }
    try {
      const failure = await sources.setAddress(input, original, { signal, log })
      if (signal.aborted) return
      log(t(failure ?? "registrySaved"))
      setStatus(failure ? "error" : "saved")
    } catch (error) {
      if (signal.aborted) return
      const detail = errorDetail(error)
      log(detail.startsWith("TimeoutError") ? t("sourceTimeout") + " " + detail : detail)
      setStatus("error")
    } finally {
      active.current = null
    }
  }

  async function copyLog() {
    try {
      await copyToPasteboard(logs.slice().reverse().join("\n"))
      setCopy("copied")
    } catch {
      setCopy("copyLogFailed")
    }
  }

  const action = t(
    busy ? "checkingSource" : status === "error" ? "retry" : original ? "saveSource" : "addSource",
  )
  return (
    <NavigationStack
      presentationSizing={isMac ? "fitted" : undefined}
      presentationDetents={["large"]}
      presentationBackground={PAGE_BACKGROUND}
      interactiveDismissDisabled={busy}
    >
      <ScrollView
        navigationTitle={title}
        navigationBarTitleDisplayMode="inline"
        frame={isMac ? { width: 460, height: 560 } : { maxWidth: "infinity" }}
        scrollDismissesKeyboard="interactively"
        background={PAGE_BACKGROUND}
        toolbar={
          saved
            ? { confirmationAction: <Button title={t("done")} action={dismiss} /> }
            : { cancellationAction: <Button title={t("cancel")} action={dismiss} /> }
        }
      >
        <VStack alignment="leading" spacing={14} padding={20} frame={full}>
          <Group>
            <HStack spacing={7} foregroundStyle={accent}>
              <Image systemName="link" />
              <Text font="headline">{t("sourceAddress")}</Text>
            </HStack>
            <TextField
              title={t("sourceAddress")}
              prompt="https://example.com/registry.json"
              axis="vertical"
              value={address}
              onChanged={setAddress}
              lineLimit={4}
              keyboardType="URL"
              textInputAutocapitalization="never"
              autocorrectionDisabled
              textFieldStyle="plain"
              disabled={busy || saved}
              frame={{ minHeight: 36 }}
            />
            <Divider />
            <Text font="footnote" foregroundStyle="secondaryLabel">
              {t("sourcePrompt")}
            </Text>
          </Group>
          {!saved ? (
            <Button
              buttonStyle={primaryButtonStyle}
              buttonBorderShape="capsule"
              controlSize="large"
              accessibilityLabel={action}
              disabled={!canSubmit}
              action={submit}
            >
              <HStack spacing={7} frame={{ maxWidth: "infinity", minHeight: 32 }}>
                {busy ? (
                  <ProgressView />
                ) : (
                  <Image
                    systemName={status === "error" ? "arrow.clockwise" : original ? "checkmark" : "plus"}
                  />
                )}
                <Text fontWeight="semibold">{action}</Text>
              </HStack>
            </Button>
          ) : null}
          {logs.length ? (
            <Group>
              <HStack spacing={8} frame={full}>
                <Text font="headline">{t("sourceLog")}</Text>
                <Spacer minLength={0} />
                <Button
                  title={t(copy === "copied" ? "copied" : "copyLog")}
                  systemImage={copy === "copied" ? "checkmark" : "doc.on.doc"}
                  buttonStyle="plain"
                  foregroundStyle={accent}
                  action={copyLog}
                />
              </HStack>
              {copy === "copyLogFailed" ? (
                <Text font="footnote" foregroundStyle="systemRed">
                  {t(copy)}
                </Text>
              ) : null}
              <Divider />
              <VStack alignment="leading" spacing={9} frame={full}>
                {logs.map((line, i) => (
                  <Text
                    key={String(logs.length - i)}
                    textSelection
                    font="footnote"
                    frame={full}
                    fontWeight={i ? "regular" : "semibold"}
                    foregroundStyle={
                      i
                        ? "secondaryLabel"
                        : saved
                          ? "systemGreen"
                          : status === "error"
                            ? "systemRed"
                            : "label"
                    }
                  >
                    {line}
                  </Text>
                ))}
              </VStack>
            </Group>
          ) : null}
        </VStack>
      </ScrollView>
    </NavigationStack>
  )
}
