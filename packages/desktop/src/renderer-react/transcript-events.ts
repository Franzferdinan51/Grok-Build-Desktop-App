/**
 * transcript-events.ts — pure parsers for the structured ACP events the
 * transcript stores as JSON strings (UX redesign, Agents window).
 *
 * The event handlers in AgentsWindow stringify plan / tool-update /
 * usage payloads into log content. Rendering those strings raw was the
 * audit's worst transcript finding ("raw JSON dumps"). These parsers
 * turn them back into structured data the UI can render properly —
 * a plan checklist, a one-line tool summary, a compact usage footer —
 * and return null when the payload doesn't match a known shape, so the
 * caller can fall back to a collapsed raw view instead of a dump.
 */

export type PlanEntry = { content: string; status: string }

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content)
  } catch {
    return null
  }
}

function firstString(rec: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = rec[k]
    if (typeof v === "string" && v.trim()) return v.trim()
  }
  return ""
}

/** Plan payload → checklist entries. Accepts a bare entries array or an
 *  event object carrying one under `entries` / `plan`. */
export function parsePlanEntries(content: string): PlanEntry[] | null {
  const parsed = parseJson(content)
  const raw: unknown = Array.isArray(parsed)
    ? parsed
    : (asRecord(parsed)?.entries ?? asRecord(parsed)?.plan)
  if (!Array.isArray(raw) || raw.length === 0) return null
  const entries: PlanEntry[] = []
  for (const item of raw) {
    const rec = asRecord(item)
    if (!rec) return null
    const text = firstString(rec, ["content", "title", "text", "step"])
    if (!text) return null
    entries.push({ content: text, status: firstString(rec, ["status"]) || "pending" })
  }
  return entries
}

export type ToolSummary = { name: string; target: string; status: string }

/** Tool-update payload → one-line summary (tool name + target + status).
 *  Handles ACP tool_call shapes: {title, kind, status, locations:[{path}]},
 *  plus looser {name/tool, command/args} variants. */
export function summarizeToolUpdate(content: string): ToolSummary | null {
  let rec = asRecord(parseJson(content))
  if (rec && !firstString(rec, ["title", "name", "tool", "kind"])) {
    const inner = asRecord(rec.update)
    if (inner) rec = inner
  }
  if (!rec) return null
  const name = firstString(rec, ["title", "name", "tool", "kind"])
  if (!name) return null
  let target = ""
  const locations = rec.locations
  if (Array.isArray(locations)) {
    for (const loc of locations) {
      const p = asRecord(loc)?.path
      if (typeof p === "string" && p) {
        target = p
        break
      }
    }
  }
  if (!target) target = firstString(rec, ["path", "file", "command", "cmd", "url"])
  if (!target) {
    const args = asRecord(rec.args ?? rec.arguments ?? rec.input ?? rec.rawInput)
    if (args) target = firstString(args, ["path", "file", "command", "cmd", "pattern", "query", "url"])
  }
  return { name, target, status: firstString(rec, ["status", "state"]) }
}

export type UsageInfo = {
  inputTokens?: number
  outputTokens?: number
  totalTokens?: number
  durationMs?: number
}

function numField(rec: Record<string, unknown>, keys: string[]): number | undefined {
  for (const k of keys) {
    const v = rec[k]
    if (typeof v === "number" && Number.isFinite(v)) return v
  }
  return undefined
}

/** Usage payload → token/duration numbers, tolerating snake_case,
 *  camelCase and one level of `usage` nesting. */
export function parseUsage(content: string): UsageInfo | null {
  const top = asRecord(parseJson(content))
  if (!top) return null
  const rec = asRecord(top.usage) ?? top
  const info: UsageInfo = {
    inputTokens: numField(rec, ["inputTokens", "input_tokens", "promptTokens", "prompt_tokens", "input"]),
    outputTokens: numField(rec, ["outputTokens", "output_tokens", "completionTokens", "completion_tokens", "output"]),
    totalTokens: numField(rec, ["totalTokens", "total_tokens", "total"]),
    durationMs: numField(rec, ["durationMs", "duration_ms", "elapsedMs", "elapsed_ms"]),
  }
  if (
    info.inputTokens === undefined &&
    info.outputTokens === undefined &&
    info.totalTokens === undefined &&
    info.durationMs === undefined
  )
    return null
  return info
}

function fmtCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "")}k`
  return String(n)
}

/** UsageInfo → "1.2k in · 340 out · 3.2s" (parts omitted when unknown). */
export function formatUsage(info: UsageInfo): string {
  const parts: string[] = []
  if (info.inputTokens !== undefined) parts.push(`${fmtCount(info.inputTokens)} in`)
  if (info.outputTokens !== undefined) parts.push(`${fmtCount(info.outputTokens)} out`)
  if (info.inputTokens === undefined && info.outputTokens === undefined && info.totalTokens !== undefined)
    parts.push(`${fmtCount(info.totalTokens)} tokens`)
  if (info.durationMs !== undefined) parts.push(`${(info.durationMs / 1000).toFixed(1)}s`)
  return parts.join(" · ")
}

/** Session titles are raw first prompts: take the first line, strip
 *  markdown heading marks and emphasis, collapse whitespace — the same
 *  cleaning Runs titles get, applied to the sessions list. */
export function cleanSessionTitle(raw: string | undefined | null): string {
  if (!raw) return "Untitled session"
  const firstLine = raw.split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? ""
  const cleaned = firstLine
    .replace(/^#{1,6}\s+/, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
  return cleaned || "Untitled session"
}

/** First non-empty line of a block, truncated — used as the collapsed
 *  label for thinking blocks. */
export function firstLinePreview(content: string, max = 64): string {
  const line = content.split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? ""
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}
