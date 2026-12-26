import { expect, test } from "bun:test"
import { createReadmeLoader, prepareMarkdown, readmeLocation } from "../../Script Library/readme"
import type { RegistryEntry } from "../../Script Library/registry"

const entry: RegistryEntry = {
  slug: "test", name: "Test", repo: "sample/scripts", commitSha: "a".repeat(40),
  readmeUrl: "https://github.com/sample/scripts/blob/main/Tools%20A/README.md",
}
const location = readmeLocation(entry)!

test("uses the current branch and rejects unexpected hosts, repositories and paths", () => {
  expect(location.raw).toBe("https://raw.githubusercontent.com/sample/scripts/main/Tools%20A/README.md")
  expect(location.api).toBe("https://api.github.com/repos/sample/scripts/contents/Tools%20A/README.md?ref=main")
  for (const url of ["https://github.com.evil/sample/scripts/blob/main/README.md",
    "https://github.com/foo/scripts/blob/main/README.md",
    "https://github.com/sample/scripts/blob/main/%2E%2E/README.md",
    "https://github.com/sample/scripts/blob/main/script.json"]) {
    expect(readmeLocation({ ...entry, readmeUrl: url })).toBeNull()
  }
})

test("resolves README links and images without changing code examples", () => {
  const code = "```md\n![image](example.png)\n<table><tr><td>sample</td></tr></table>\n```"
  const blocks = prepareMarkdown("![pic](./img/a.png)\n[help](../help.md)\n" + code, location)
  expect(blocks).toEqual([{ text: "![pic](" + location.raw.replace("README.md", "img/a.png") +
    ")\n[help](" + location.web.replace("Tools%20A/README.md", "help.md") + ")\n" + code }])
})

test("converts HTML screenshot tables into ordered titles, images and captions", () => {
  const html = `# App

<table>
<thead><tr><th width="25%">One</th><th>Two</th></tr></thead>
<tbody>
<tr><td><img src="assets/1.webp" alt="A" /></td><td><a href="2"><img alt="B" src="assets/2.webp"></a></td></tr>
<tr><td><sub>First &amp; second</sub></td><td><sub>Dark mode</sub></td></tr>
</tbody></table>

## Guide`
  expect(prepareMarkdown(html, location)).toEqual([{ text: "# App" }, { images: [
    { title: "One", caption: "First & second", url: location.raw.replace("README.md", "assets/1.webp") },
    { title: "Two", caption: "Dark mode", url: location.raw.replace("README.md", "assets/2.webp") },
  ] }, { text: "## Guide" }])
})

test("handles linked HTML images in pipe tables and plain HTML tables", () => {
  const result = prepareMarkdown('| Example |\n|:---:|\n| <a href="img"><img src="image.jpg"></a> |', location)
  expect(result).toEqual([{ images: [{ title: "Example", caption: "", url: location.raw.replace("README.md", "image.jpg") }] }])
  expect(prepareMarkdown("<table><tr><th>Header</th></tr><tr><td>Value</td></tr></table>", location))
    .toEqual([{ text: "| Header |\n| --- |\n| Value |" }])
})

test("requests a fresh document per opening and falls back to the GitHub API", async () => {
  const requests: string[] = []
  const replies = ["<html>failure</html>", "# First", "# Updated", "", "a".repeat(512 * 1024 + 1)]
  const load = createReadmeLoader(async url => { requests.push(url); return replies.shift()! })
  expect(requests).toHaveLength(0)
  expect(await load(entry)).toEqual([{ text: "# First" }])
  expect(await load(entry)).toEqual([{ text: "# Updated" }])
  expect(requests).toEqual([location.raw, location.api, location.raw])
  await expect(load(entry)).rejects.toThrow()
  expect(replies).toHaveLength(0)
})
