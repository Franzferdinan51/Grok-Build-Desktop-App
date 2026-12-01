/**
 * transcript-groups.ts — process grouping + activity summaries for the
 * Agents transcript (DeepSeek Harness study, patterns P1/P2/P6).
 *
 * DSH's chat folds a turn's adjacent reasoning + tool calls into one
 * "process group" whose header is a generated summary — tool names
 * classified into categories with running/closed verb forms ("Reading
 * files" → "Read files") — instead of one row per call. This module is
 * the pure core of that reading model for GBD's log entries:
 *
 * - text entries are replies: they stand alone and break groups.
 * - plan / usage / error entries stand alone (plan already renders as
 *   a checklist card; an error must stay in the reader's face).
 * - thought / tool / phase entries collect into process groups.
 *
 * Classification keys on the ACP tool `kind` the payload already
 * carries, with a name-based fallback for kind-less payloads (the
 * classification-by-recorded-name rule is DSH's; the ACP kind mapping
 * is GBD's). Counts count calls — including the ×N aggregation the
 * event path already applies — never successes.
 */

import { summarizeToolUpdate } from "./transcript-events.ts"

export type GroupLog = {
  kind: "text" | "thought" | "error" | "phase" | "plan" | "tool" | "usage"
  content: string
  repeat?: number
}

export type ToolCategory =
  | "read" | "edit" | "search" | "commands" | "code"
  | "webSearch" | "webFetch" | "subagents" | "plan" | "tools"

const CATEGORY_LABELS: Record<ToolCategory, { running: string; closed: string }> = {
  read: { running: "Reading files", closed: "Read files" },
  edit: { running: "Editing files", closed: "Edited files" },
  search: { running: "Searching code", closed: "Searched code" },
  commands: { running: "Running commands", closed: "Ran commands" },
  code: { running: "Running code", closed: "Ran code" },
  webSearch: { running: "Searching the web", closed: "Searched the web" },
  webFetch: { running: "Visiting web pages", closed: "Visited web pages" },
  subagents: { running: "Coordinating subagents", closed: "Coordinated subagents" },
  plan: { running: "Updating the plan", closed: "Updated the plan" },
  tools: { running: "Calling tools", closed: "Called tools" },
}

const ACP_KIND_CATEGORY: Record<string, ToolCategory> = {
  read: "read",
  edit: "edit",
  delete: "edit",
  move: "edit",
  search: "search",
  execute: "commands",
  fetch: "webFetch",
  switch_mode: "plan",
}

/** The ACP `kind` field of a tool payload, when it carries one. The
 *  renderer stores the raw update JSON, so this re-reads the same
 *  record summarizeToolUpdate unwraps. */
function toolKindOf(content: string): string {
  try {
    const parsed: unknown = JSON.parse(content)
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return ""
    const rec = parsed as Record<string, unknown>
    if (typeof rec.kind === "string" && rec.kind) return rec.kind
    const inner = rec.update
    if (typeof inner === "object" && inner !== null && !Array.isArray(inner)) {
      const k = (inner as Record<string, unknown>).kind
      if (typeof k === "string" && k) return k
    }
  } catch { /* not JSON — no kind */ }
  return ""
}

/** Name-based fallback for payloads without a usable ACP kind. Order
 *  matters: specific names win over generic ones (a `web_search` is
 *  not a code search; a `spawn_subagent` is not a command). */
function categoryFromName(name: string): ToolCategory {
  const n = name.toLowerCase()
  if (n.includes("web_search") || n.includes("websearch")) return "webSearch"
  if (n.includes("subagent") || n === "task" || n.includes("spawn")) return "subagents"
  if (n.includes("grep") || n.includes("glob") || n.includes("search")) return "search"
  if (n.includes("read")) return "read"
  if (n.includes("edit") || n.includes("write") || n.includes("patch") || n.includes("apply")) return "edit"
  if (n.includes("run_code")) return "code"
  if (n.includes("bash") || n.includes("exec") || n.includes("shell") || n.includes("command")) return "commands"
  if (n.includes("fetch") || n.includes("http")) return "webFetch"
  return "tools"
}

/** Category of one tool log entry, or null when the entry carries no
 *  countable call (unparseable payloads still join the group — they
 *  just add no category, like DSH's context rows). */
export function toolCategoryOf(content: string): ToolCategory | null {
  const sum = summarizeToolUpdate(content)
  if (!sum) return null
  const kind = toolKindOf(content)
  if (kind === "think") return null // reasoning wearing a tool costume
  const byKind = ACP_KIND_CATEGORY[kind]
  if (byKind) return byKind
  return categoryFromName(sum.name)
}

const SETTLED = new Set(["completed", "complete", "done", "failed", "error", "cancelled", "canceled"])

/** A tool entry is live while its status is anything but settled —
 *  pending / in_progress / unknown all mean "no result yet". */
export function toolIsLive(content: string): boolean {
  const sum = summarizeToolUpdate(content)
  if (!sum) return false
  return !SETTLED.has(sum.status.toLowerCase())
}

/** Whitespace-collapsed, capped detail line (DSH caps live detail at
 *  160 characters; the same cap reads well on closed summaries). */
export function capDetail(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

export type ProcessGroup = {
  type: "group"
  logs: GroupLog[]
  /** Ranked category counts: count desc, ties keep first occurrence. */
  counts: { category: ToolCategory; count: number }[]
  /** Category of the newest still-live tool call, when one exists. */
  liveCategory: ToolCategory | null
  /** Target of that live call, capped — the header's live detail. */
  liveDetail: string
  /** The group has ended (a later segment exists, or the turn closed). */
  closed: boolean
  /** Any member failed — failed work never folds quietly (P2). */
  failed: boolean
}

export type Segment =
  | ProcessGroup
  | { type: "reply"; log: GroupLog }
  | { type: "standalone"; log: GroupLog }

function joinLabels(labels: string[]): string {
  if (labels.length === 0) return ""
  if (labels.length === 1) return labels[0]
  const rest = labels.slice(1).map((l) => l.charAt(0).toLowerCase() + l.slice(1))
  if (labels.length === 2) return `${labels[0]} and ${rest[0]}`
  return `${labels[0]}, ${rest.join(", ")}`
}

/** Closed-group header: top three categories by count, no counts
 *  shown (DSH's rule — the header names the work, the body has the
 *  numbers). A reasoning-only group is an analysis, not a tool run. */
export function groupClosedTitle(group: ProcessGroup): string {
  if (group.counts.length === 0) return "Analysis completed"
  const top = group.counts.slice(0, 3).map((c) => CATEGORY_LABELS[c.category].closed)
  const title = joinLabels(top)
  return group.counts.length > 3 ? `${title} etc.` : title
}

/** Running-group header: the live category in its running form plus
 *  its detail; with nothing live, the work so far in closed form
 *  followed by DSH's next-step phrase; with nothing at all yet, the
 *  analysis label. */
export function groupRunningTitle(group: ProcessGroup): string {
  if (group.liveCategory) {
    const base = CATEGORY_LABELS[group.liveCategory].running
    return group.liveDetail ? `${base} · ${group.liveDetail}` : base
  }
  if (group.counts.length === 0) return "Analyzing the request"
  return `${groupClosedTitle(group)}, thinking about the next step`
}

const GROUP_KINDS = new Set(["thought", "tool", "phase"])

/**
 * Fold one message's log entries into render segments.
 * `messageLive` marks the message whose run is still streaming: only
 * its last group can be open (running); every other group is closed.
 */
export function groupTranscript(logs: GroupLog[], messageLive: boolean): Segment[] {
  const segments: Segment[] = []
  let current: GroupLog[] = []
  const flush = (closed: boolean) => {
    if (current.length === 0) return
    segments.push(buildGroup(current, closed))
    current = []
  }
  for (const log of logs) {
    if (GROUP_KINDS.has(log.kind)) {
      current.push(log)
    } else {
      flush(true)
      segments.push(log.kind === "text" ? { type: "reply", log } : { type: "standalone", log })
    }
  }
  flush(!messageLive)
  return segments
}

function buildGroup(logs: GroupLog[], closed: boolean): ProcessGroup {
  const countsMap = new Map<ToolCategory, number>()
  const firstSeen: ToolCategory[] = []
  let liveCategory: ToolCategory | null = null
  let liveDetail = ""
  let failed = false
  for (const log of logs) {
    if (log.kind !== "tool") continue
    const category = toolCategoryOf(log.content)
    const sum = summarizeToolUpdate(log.content)
    if (sum && /fail|error/i.test(sum.status)) failed = true
    if (category) {
      if (!countsMap.has(category)) firstSeen.push(category)
      countsMap.set(category, (countsMap.get(category) ?? 0) + (log.repeat ?? 1))
    }
    if (!closed && toolIsLive(log.content)) {
      // The newest live call owns the header; later members overwrite.
      liveCategory = category
      liveDetail = sum ? capDetail(sum.target || sum.name) : ""
    }
  }
  const counts = firstSeen
    .map((category) => ({ category, count: countsMap.get(category) ?? 0 }))
    .sort((a, b) => b.count - a.count || firstSeen.indexOf(a.category) - firstSeen.indexOf(b.category))
  return { type: "group", logs, counts, liveCategory, liveDetail, closed, failed }
}

/** "Completed in 1m 23s" duration formatting (DSH's footer wording):
 *  whole seconds, no leading zeros, hours from 60 minutes. */
export function formatTurnDuration(durationMs: number): string {
  const totalSec = Math.max(0, Math.round(durationMs / 1000))
  if (totalSec < 60) return `${totalSec}s`
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  if (m < 60) return `${m}m ${s}s`
  const h = Math.floor(m / 60)
  return `${h}h ${m % 60}m`
}
