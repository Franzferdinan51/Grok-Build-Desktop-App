/**
 * services.ts — the gateway's read-only views of the local stack.
 *
 * Everything here is a probe or a listing: grok-local JSON/text CLI
 * surfaces, the SystemOne shim health endpoint (:8766), and LM Studio's
 * model list (:1234). NOTHING here loads, unloads, or mutates a model —
 * the only LM Studio call is `GET /api/v0/models`.
 */
import { execFile } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { parseModelsList, parseSessionsList } from "./protocol.ts"

export const LM_STUDIO_URL = "http://127.0.0.1:1234"
export const SYSTEMONE_URL = "http://127.0.0.1:8766"
export const GROK_HOME = join(homedir(), ".grok-local")

/** Resolve the grok-local binary the same way the desktop resolver does. */
export function resolveGrokLocal(): string {
  const fromEnv = process.env.GROK_LOCAL_PATH?.trim()
  if (fromEnv) return fromEnv
  const local = join(homedir(), ".local", "bin", "grok-local")
  if (existsSync(local)) return local
  return "grok-local"
}

function runCli(cli: string, args: string[], timeoutMs = 20_000, cwd?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cli, args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, cwd }, (error, stdout) => {
      if (error) reject(error)
      else resolve(String(stdout))
    })
  })
}

async function fetchJson(url: string, timeoutMs = 3_000): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`)
  return res.json()
}

/** BackendStatus shape from packages/types. */
export async function backendStatus(cli: string) {
  try {
    const raw = await runCli(cli, ["version", "--json"], 10_000)
    const parsed = JSON.parse(raw) as Record<string, string>
    return {
      available: true,
      command: cli,
      home: homedir(),
      version: typeof parsed.grokLocal === "string" ? parsed.grokLocal.replace(/\s*\(.*\)\s*$/, "") : undefined,
      grokBuildBase: typeof parsed.grokBuild === "string" ? parsed.grokBuild.replace(/\s*\(.*\)\s*$/, "") : undefined,
    }
  } catch (error) {
    return { available: false, command: cli, error: error instanceof Error ? error.message : String(error) }
  }
}

export type LmStudioProbe = { reachable: boolean; loadedModels: string[]; total: number; models: Array<Record<string, any>> }

export async function lmStudioProbe(): Promise<LmStudioProbe> {
  try {
    const body = await fetchJson(`${LM_STUDIO_URL}/api/v0/models`)
    const models = Array.isArray(body?.data) ? body.data : []
    return {
      reachable: true,
      loadedModels: models.filter((m: any) => m?.state === "loaded").map((m: any) => String(m.id)),
      total: models.length,
      models,
    }
  } catch {
    return { reachable: false, loadedModels: [], total: 0, models: [] }
  }
}

/** Model catalog in the desktop renderer's shape (defaultModel/models/details). Read-only. */
export async function modelCatalog(cli: string) {
  const parsed = parseModelsList(await runCli(cli, ["models"]))
  const lm = await lmStudioProbe()
  const lmById = new Map(lm.models.map((m: any) => [String(m.id), m]))
  const details = parsed.models
    .filter((id) => lmById.has(id))
    .map((id) => {
      const m = lmById.get(id) as Record<string, any>
      const loaded = lm.reachable ? m.state === "loaded" : undefined
      return {
        id,
        loaded,
        contextLength: loaded && typeof m.loaded_context_length === "number" ? m.loaded_context_length : undefined,
        maxContextLength: typeof m.max_context_length === "number" ? m.max_context_length : undefined,
        engine: "lmstudio" as const,
      }
    })
  return { defaultModel: parsed.defaultModel, models: parsed.models, details }
}

/** SystemOne status: shim health + config pins + last-route evidence (all reads). */
export async function systemOneStatus() {
  let shimHealthy = false
  try {
    const health = await fetchJson(`${SYSTEMONE_URL}/healthz`)
    shimHealthy = health?.ok === true
  } catch { shimHealthy = false }

  let modelSelection = "pinned"
  let thinking = "auto"
  try {
    const config = readFileSync(join(GROK_HOME, "config.toml"), "utf8")
    const section = config.match(/\[systemone\]([\s\S]*?)(?:\n\[|$)/)?.[1] ?? ""
    modelSelection = section.match(/model_selection\s*=\s*"([^"]+)"/)?.[1] ?? modelSelection
    thinking = section.match(/thinking\s*=\s*"([^"]+)"/)?.[1] ?? thinking
  } catch { /* config unreadable -> defaults shown, never invented */ }

  let lastDecision: unknown = null
  try {
    lastDecision = JSON.parse(readFileSync(join(GROK_HOME, "systemone-last-route.json"), "utf8"))
  } catch { lastDecision = null }

  return {
    shimHealthy,
    shimUrl: SYSTEMONE_URL,
    decisionModel: "d1-2b",
    fastModel: "d1-omni-2b",
    modelSelection,
    thinking,
    lastDecision,
  }
}

/** Sessions in the desktop renderer's StoredChatSummary-ish shape. */
export async function sessionsList(cli: string) {
  // sessions list is cwd-scoped: from a project dir it lists only that
  // project. From the home dir it lists the global session store.
  const parsed = parseSessionsList(await runCli(cli, ["sessions", "list"], 20_000, homedir()))
  return parsed.slice(0, 100).map((s) => ({
    id: s.id,
    workspace: "",
    title: s.summary && s.summary !== "(no summary)" ? s.summary : "(no summary)",
    createdAt: Date.parse(s.created) || 0,
    updatedAt: Date.parse(s.updated) || 0,
    messageCount: 0,
    sessionId: s.id,
    sessionStatus: s.status,
  }))
}
