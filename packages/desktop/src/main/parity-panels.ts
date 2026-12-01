/**
 * Phase 4 parity data — read-only listings for the React panels.
 *
 * Everything here is a pure parser or a confined filesystem listing:
 *  - `grok-local mcp list` / `plugin list` text output (the CLI has no
 *    JSON mode for these; the parsers tolerate drift by returning what
 *    they can prove and never inventing rows).
 *  - `grok-local inspect --json` hooks array (already-structured data).
 *  - ~/.grok-local/agentflow/plans/<id>/PLAN.md (name + mtime only,
 *    plus the first markdown heading as the title).
 *  - ~/.grok-local/bundled/{agents,personas,roles,workflows} file names.
 *  - ~/.grok-local/memory/ file metadata + MEMORY.md section headings.
 *
 * No function writes, loads a model, or returns secret material: memory
 * file *contents* are never read beyond heading lines of MEMORY.md.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "fs"
import { homedir } from "os"
import { join } from "path"

export type McpServerEntry = { name: string; target: string; scope?: string }
export type PluginEntry = { id: string; name: string; source: string }
export type HookEntry = { event: string; hookType: string; target: string; status: string }
export type BundledEntry = { name: string; kind: "agent" | "persona" | "role" | "workflow" }
export type AgentflowPlan = { id: string; title: string; updatedAt: number }
export type GrokMemoryFile = { name: string; size: number; updatedAt: number }
export type GrokMemorySummary = { files: GrokMemoryFile[]; headings: string[]; memoryV2Entries: number }

export function grokLocalHome(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.GROK_HOME?.trim()
  return override || join(homedir(), ".grok-local")
}

/** `grok-local mcp list` prints lines like:
 *    `  browseros: http://127.0.0.1:9003/mcp (project)`
 *    `  rea: /Users/.../rea mcp` */
export function parseMcpList(text: string): McpServerEntry[] {
  const out: McpServerEntry[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const match = /^([A-Za-z0-9._-]+):\s+(.+)$/.exec(line)
    if (!match) continue
    let target = match[2]!.trim()
    let scope: string | undefined
    const scopeMatch = /\(([^)]+)\)\s*$/.exec(target)
    if (scopeMatch) {
      scope = scopeMatch[1]
      target = target.slice(0, scopeMatch.index).trim()
    }
    out.push({ name: match[1]!, target, scope })
  }
  return out
}

/** `grok-local plugin list` prints lines like:
 *    `  exec-reviewer-f557f949: exec-reviewer [local: /path]` */
export function parsePluginList(text: string): PluginEntry[] {
  const out: PluginEntry[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const match = /^([A-Za-z0-9._-]+):\s+(\S+)\s*(?:\[(.*)\])?$/.exec(line)
    if (!match) continue
    out.push({ id: match[1]!, name: match[2]!, source: match[3]?.trim() ?? "" })
  }
  return out
}

type InspectShape = { hooks?: unknown }
export function parseInspectHooks(jsonText: string): HookEntry[] {
  let parsed: InspectShape
  try { parsed = JSON.parse(jsonText) as InspectShape } catch { return [] }
  if (!Array.isArray(parsed.hooks)) return []
  const out: HookEntry[] = []
  for (const hook of parsed.hooks as Record<string, unknown>[]) {
    if (!hook || typeof hook !== "object") continue
    out.push({
      event: typeof hook.event === "string" ? hook.event : "unknown",
      hookType: typeof hook.hookType === "string" ? hook.hookType : "",
      target: typeof hook.target === "string" ? hook.target : "",
      status: typeof hook.compatibilityStatus === "string" ? hook.compatibilityStatus : "",
    })
  }
  return out
}

/** Dedupe hooks by event+target (inspect repeats one row per event). */
export function dedupeHooks(hooks: HookEntry[]): HookEntry[] {
  const seen = new Set<string>()
  return hooks.filter((h) => {
    const key = `${h.event}::${h.target}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const MAX_PLANS = 60

export function listAgentflowPlans(home: string = grokLocalHome()): AgentflowPlan[] {
  const root = join(home, "agentflow", "plans")
  if (!existsSync(root)) return []
  let entries: string[]
  try { entries = readdirSync(root) } catch { return [] }
  const plans: AgentflowPlan[] = []
  for (const entry of entries) {
    const planPath = join(root, entry, "PLAN.md")
    if (!existsSync(planPath)) continue
    let title = entry
    let updatedAt = 0
    try {
      updatedAt = statSync(planPath).mtimeMs
      const text = readFileSync(planPath, "utf8").slice(0, 4_000)
      const heading = text.split(/\r?\n/).map((l) => l.trim()).find((l) => l.startsWith("#"))
      if (heading) title = heading.replace(/^#+\s*/, "").trim() || entry
    } catch { continue }
    plans.push({ id: entry, title, updatedAt })
  }
  return plans.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_PLANS)
}

/**
 * Read one plan's markdown body for the Plans detail view (UX
 * redesign). The id is a directory name handed out by
 * listAgentflowPlans; anything carrying a path separator is rejected
 * so the read stays confined to the plans root. Bodies are capped —
 * a plan is a document, not a data dump.
 */
export function readAgentflowPlanBody(id: string, home: string = grokLocalHome()): string | null {
  if (!id || id.includes("/") || id.includes("\\") || id.includes("..")) return null
  const planPath = join(home, "agentflow", "plans", id, "PLAN.md")
  try {
    return readFileSync(planPath, "utf8").slice(0, 64_000)
  } catch {
    return null
  }
}

export function listBundled(home: string = grokLocalHome()): BundledEntry[] {
  const kinds: { dir: string; kind: BundledEntry["kind"] }[] = [
    { dir: "agents", kind: "agent" },
    { dir: "personas", kind: "persona" },
    { dir: "roles", kind: "role" },
    { dir: "workflows", kind: "workflow" },
  ]
  const out: BundledEntry[] = []
  for (const { dir, kind } of kinds) {
    const root = join(home, "bundled", dir)
    if (!existsSync(root)) continue
    let entries: string[]
    try { entries = readdirSync(root) } catch { continue }
    for (const entry of entries.sort()) {
      out.push({ name: entry.replace(/\.(md|toml|rhai)$/i, ""), kind })
    }
  }
  return out
}

export function grokMemorySummary(home: string = grokLocalHome()): GrokMemorySummary {
  const root = join(home, "memory")
  const files: GrokMemoryFile[] = []
  let headings: string[] = []
  if (existsSync(root)) {
    let entries: string[]
    try { entries = readdirSync(root) } catch { entries = [] }
    for (const entry of entries) {
      try {
        const stat = statSync(join(root, entry))
        if (stat.isFile()) files.push({ name: entry, size: stat.size, updatedAt: stat.mtimeMs })
      } catch { /* skip unreadable */ }
    }
    const memoryMd = join(root, "MEMORY.md")
    if (existsSync(memoryMd)) {
      try {
        headings = readFileSync(memoryMd, "utf8")
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => /^#{1,3}\s/.test(l))
          .map((l) => l.replace(/^#+\s*/, ""))
          .slice(0, 30)
      } catch { headings = [] }
    }
  }
  let memoryV2Entries = 0
  const v2 = join(home, "memory-v2")
  if (existsSync(v2)) {
    try { memoryV2Entries = readdirSync(v2).length } catch { memoryV2Entries = 0 }
  }
  return { files: files.sort((a, b) => b.updatedAt - a.updatedAt), headings, memoryV2Entries }
}
