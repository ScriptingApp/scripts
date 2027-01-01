import type { RegistryEntry } from "./registry"
import { isGitee } from "./releases"

// Follow the README's branch so opening a document does not depend on the scan date.
export function readmeLocation(entry: RegistryEntry) {
  const web = entry.readmeUrl
  if (!web) return null
  const match = web.match(/^https:\/\/(github|gitee)\.com\/([\w.-]+\/[\w.-]+)\/blob\/([^/?#]+)\/([^?#]+)$/)
  if (!match) return null
  const [, host, repo, branch, path] = match
  const gitee = isGitee(entry) && entry.trust !== "official"
  if (host !== (gitee ? "gitee" : "github")) return null
  const expected = entry.trust === "official" ? "ScriptingApp/scripts" : entry.repo
  if (repo.toLowerCase() !== expected?.toLowerCase()) return null
  try {
    const fields = [...repo.split("/"), ...path.split("/")].map(part => decodeURIComponent(part))
    if (fields.some(part => !part || /^\.{1,2}$/.test(part) || /[/\\\x00-\x1f]/.test(part))) return null
    if (!/^readme(?:\.md)?$/i.test(fields[fields.length - 1])) return null
    if (decodeURIComponent(branch).split("/").some(s => !s || /^\.{1,2}$/.test(s) || s.includes("\\"))) return null
  } catch { return null }
  const rawBase = gitee
    ? "https://raw.giteeusercontent.com/" + repo + "/raw/"
    : "https://raw.githubusercontent.com/" + repo + "/"
  return {
    raw: rawBase + branch + "/" + path,
    api: gitee ? null : "https://api.github.com/repos/" + repo + "/contents/" + path + "?ref=" + branch,
    web,
  }
}

type Location = NonNullable<ReturnType<typeof readmeLocation>>
export type ReadmeImage = { url: string; title: string; caption: string }
export type ReadmeBlock = { text: string } | { images: ReadmeImage[] }

function resolve(target: string, image: boolean, location: Location) {
  if (/^https:\/\//i.test(target)) return target
  if (!image && /^(?:http:\/\/|mailto:|#)/i.test(target)) return target
  if (!target || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(target) || /[\\\x00-\x1f]/.test(target)) return "#"
  const base = (image ? location.raw : location.web).split("/")
  const root = base[2] === "raw.githubusercontent.com" ? 6 : 7
  base.pop()
  if (target.startsWith("/")) base.length = root
  for (const part of target.split("/")) {
    if (part === "..") {
      if (base.length > root) base.pop()
    } else if (part && part !== ".") base.push(part.replace(/ /g, "%20"))
  }
  return base.join("/")
}

function plain(html: string) {
  return html.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'").replace(/&amp;/gi, "&").trim()
}

function imageIn(cell: string, location: Location, title = "", caption = ""): ReadmeImage | null {
  const tag = cell.match(/<img\b[^>]*>/i)?.[0]
  if (!tag) return null
  const src = tag.match(/\ssrc\s*=\s*["']([^"']+)["']/i)?.[1]
  const alt = tag.match(/\salt\s*=\s*["']([^"']+)["']/i)?.[1]
  const url = resolve(plain(src || ""), true, location)
  return url === "#" ? null : { url, title: plain(title || alt || ""), caption: plain(caption) }
}

// GitHub READMEs mix HTML tables, pipe tables and standard Markdown. Keep fenced
// examples intact and let native views lay out screenshot columns at readable widths.
export function prepareMarkdown(source: string, location: Location): ReadmeBlock[] {
  const blocks: ReadmeBlock[] = []
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/)
  let text: string[] = []
  let fence = ""
  function flush() {
    const value = text.join("\n").trim()
    if (value) blocks.push({ text: value })
    text = []
  }
  function table(rows: string[][]) {
    const index = rows.findIndex(row => row.some(cell => /<img\b/i.test(cell)))
    if (index < 0) {
      const formatted = rows.map(row => "| " + row.map(plain).join(" | ") + " |")
      if (rows.length) formatted.splice(1, 0, "|" + " --- |".repeat(rows[0].length))
      text.push(...formatted)
      return
    }
    const pictures: ReadmeImage[] = []
    for (const row of rows.slice(index)) {
      row.forEach((cell, col) => {
        const item = imageIn(cell, location, rows[index - 1]?.[col], rows[index + 1]?.[col])
        if (item) pictures.push(item)
      })
    }
    flush()
    if (pictures.length) blocks.push({ images: pictures })
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1]
    if (marker) {
      if (!fence) fence = marker
      else if (marker.startsWith(fence)) fence = ""
      text.push(line)
      continue
    }
    if (fence || /^(?: {4}|\t)/.test(line)) {
      text.push(line)
      continue
    }
    if (/^\s*<table\b/i.test(line)) {
      let end = i
      while (end < lines.length && !/<\/table>/i.test(lines[end])) end++
      if (end < lines.length) {
        const html = lines.slice(i, end + 1).join("\n")
        const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(row =>
          [...row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(cell => cell[1]))
        table(rows)
        i = end
        continue
      }
    }
    if (/^\s*\|/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || "") &&
        /^\s*\|.*<img\b/i.test(lines[i + 2] || "")) {
      const cells = (s: string) => s.trim().slice(1, -1).split("|")
      table([cells(line), cells(lines[i + 2])])
      i += 2
      continue
    }
    if (/^\s*(?:<a\b[^>]*>\s*)?<img\b/i.test(line)) {
      const images = [...line.matchAll(/<img\b[^>]*>/gi)].map(m => imageIn(m[0], location))
        .filter((img): img is ReadmeImage => !!img)
      flush()
      if (images.length) blocks.push({ images })
      continue
    }
    if (/^\s*<a\s+(?:id|name)=["'][^"']+["']><\/a>\s*$/i.test(line)) continue
    text.push(line.replace(/\x60+[^\x60]*\x60+|(!?\[[^\]]*\]\()([^\s)]+)(?=[\s)])/g,
      (all, prefix, target) => prefix ? prefix + resolve(target, prefix.startsWith("!"), location) : all))
  }
  flush()
  return blocks
}

export function createReadmeLoader(read: (url: string) => Promise<string>) {
  return async (entry: RegistryEntry) => {
    const location = readmeLocation(entry)
    if (!location) throw new Error("Invalid README URL")
    // No persistence or cross-open cache. Use GitHub's contents API when raw is unreachable.
    for (const url of [location.raw, location.api]) {
      if (!url) continue
      try {
        const text = await read(url)
        if (text.length > 512 * 1024 || /^\s*<(?:!doctype html|html\b)/i.test(text)) continue
        const blocks = prepareMarkdown(text, location)
        if (blocks.length) return blocks
      } catch {
        // The sheet offers a retry when no source succeeds.
      }
    }
    throw new Error("README unavailable")
  }
}
