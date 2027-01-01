import { fetch, Script, useEffect, useMemo, useState } from "scripting"
import { copyToPasteboard, launchInstall } from "./actions"
import type { RegistryEntry } from "./registry"
import { createInstallResolver, installMethod } from "./releases"

const resolveResource = createInstallResolver(fetch)

function makeLinks(resource: string | null) {
  return {
    resource,
    scheme: resource ? Script.createImportScriptsURLScheme([resource]) : null,
  }
}

type Links = ReturnType<typeof makeLinks>

// Resolve only for an open detail. An early tap must await the same choice as
// the displayed resource and scheme, even when the toolbar button replaces the hero.
export function useInstallLinks(entry: RegistryEntry) {
  const session = useMemo(() => {
    let pending: Promise<Links> | undefined
    return {
      active: false,
      installing: false,
      copyTimer: undefined as ReturnType<typeof setTimeout> | undefined,
      resolve() {
        return (pending ??= resolveResource(entry).then(makeLinks))
      },
    }
  }, [entry])
  const [resolved, setResolved] = useState<{ entry: RegistryEntry; links: Links } | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    session.active = true
    setCopied(false)
    void session.resolve().then((links) => {
      if (session.active) setResolved({ entry, links })
    })
    return () => {
      session.active = false
      clearTimeout(session.copyTimer)
    }
  }, [session])

  async function install(approved?: RegistryEntry) {
    if (session.installing) return
    session.installing = true
    try {
      const { scheme } = await session.resolve()
      if (session.active) await launchInstall(entry, scheme, approved)
    } finally {
      session.installing = false
    }
  }

  async function copy(kind: keyof Links) {
    const value = (await session.resolve())[kind]
    if (!session.active || !value) return
    await copyToPasteboard(value)
    if (!session.active) return
    setCopied(true)
    clearTimeout(session.copyTimer)
    session.copyTimer = setTimeout(() => setCopied(false), 1600)
  }

  const links = resolved?.entry === entry ? resolved.links : null
  return {
    ...(links ?? { resource: "…", scheme: "…" }),
    method: installMethod(links?.resource),
    copied,
    install,
    copyScheme: () => copy("scheme"),
    copyResource: () => copy("resource"),
  }
}
