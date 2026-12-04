import type { TextLine } from "./types"

export interface AiHit {
  lineIndex: number
  exactText: string
  category: string
  confidence: string
}

const WINDOW = 40

const INSTRUCTIONS = [
  "You are an on-device privacy assistant for a screenshot redaction tool.",
  "You are given numbered OCR lines from one screenshot.",
  "Find values a person would not want to publish: personal names (even when unlabeled without '姓名:'),",
  "street/building/room addresses (including wrapped continuation lines),",
  "companies or schools tied to a specific person, personal account handles, and order / tracking numbers.",
  "Never report generic UI text, dates, birth dates, watermarks, uppercase logos/acronyms (e.g. CHSI, PDF, VIP, APP),",
  "section titles, phone numbers, passwords, or 18-digit ID numbers.",
  "Return the exact substring copied verbatim from the line, without its field label",
  "(for '姓名: 张三' return only '张三'; for unlabeled '李明轩' return '李明轩').",
  "Use the 0-based line index shown in brackets.",
].join(" ")

const SCHEMA: JSONSchemaObject = {
  type: "object",
  description: "Sensitive entities found in the OCR lines",
  required: true,
  properties: {
    entities: {
      type: "array",
      description: "one entry per sensitive item",
      required: true,
      items: {
        type: "object",
        description: "a sensitive item",
        required: true,
        properties: {
          lineIndex: {
            type: "number",
            required: true,
            description: "0-based line index shown in [brackets]",
          },
          exactText: {
            type: "string",
            required: true,
            description: "verbatim substring copied from that line, label excluded",
          },
          category: {
            type: "string",
            required: true,
            description:
              "entity category: personName | address | organization | accountHandle | orderCode",
          },
          confidence: {
            type: "string",
            required: true,
            description: "confidence level: high or medium",
          },
        },
      },
    },
  },
}

export function isAiAvailable(): boolean {
  try {
    return typeof LanguageModelSession !== "undefined" && LanguageModelSession.isAvailable === true
  } catch {
    return false
  }
}

/** Apple Intelligence pass. Returns an empty array when the model is unavailable. */
export async function scanWithAi(lines: TextLine[]): Promise<AiHit[]> {
  if (!isAiAvailable() || lines.length === 0) return []

  const hits: AiHit[] = []
  let session: LanguageModelSession | null = null
  try {
    session = new LanguageModelSession({ instructions: INSTRUCTIONS })
    session.prewarm("You are an on-device privacy assistant")

    for (let from = 0; from < lines.length; from += WINDOW) {
      const to = Math.min(lines.length, from + WINDOW)
      const block: string[] = []
      for (let i = from; i < to; i++) block.push("[" + i + "] " + lines[i].text)
      const prompt = "OCR lines:\n" + block.join("\n") + "\n\nList the sensitive values."

      const reply = await session.respond<{ entities?: AiHit[] }>(prompt, {
        temperature: 0.1,
        maxResponseTokens: 900,
        schema: SCHEMA,
      })
      const payload = reply.json
      if (payload != null && Array.isArray(payload.entities)) {
        for (const entity of payload.entities) {
          if (entity == null || typeof entity.exactText !== "string") continue
          const lineIndex = typeof entity.lineIndex === "number" ? entity.lineIndex : -1
          hits.push({
            lineIndex,
            exactText: entity.exactText,
            category: typeof entity.category === "string" ? entity.category : "unknown",
            confidence: typeof entity.confidence === "string" ? entity.confidence : "medium",
          })
        }
      }
    }
  } catch (e) {
    console.warn("ai scan failed", e)
  } finally {
    try {
      session?.dispose()
    } catch (e) {
      console.warn("dispose session failed", e)
    }
  }
  return hits
}
