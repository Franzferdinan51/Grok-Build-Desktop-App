/**
 * LM Studio loaded-state merge for the model picker (Phase 2).
 *
 * Read-only: the only LM Studio call the desktop makes for this is
 * `GET http://127.0.0.1:1234/api/v0/models`. Nothing here (or in the
 * caller) ever loads or unloads a model — browsing the catalog must
 * never change LM Studio state.
 *
 * A catalog entry counts as an LM Studio model when its grok-local
 * `[model.<id>]` table points at the LM Studio endpoint
 * (127.0.0.1/localhost :1234), or — when it has no table — when its id
 * matches an id LM Studio itself reports (the `grok models` catalog
 * lists LM Studio models by their LM Studio id directly).
 */

import type { GrokModelTable } from "./grok-model-tables"

export type LmStudioModelState = {
  id: string
  loaded: boolean
  maxContextLength?: number
  loadedContextLength?: number
}

export type GrokBuildModelInfo = {
  id: string
  /** Only set for LM Studio models when LM Studio answered. */
  loaded?: boolean
  /** Effective context: loaded context when loaded, else max/config. */
  contextLength?: number
  maxContextLength?: number
  engine?: "lmstudio"
}

export function isLmStudioBaseUrl(baseUrl: string | undefined): boolean {
  if (!baseUrl) return false
  try {
    const url = new URL(baseUrl)
    return (url.hostname === "127.0.0.1" || url.hostname === "localhost") && url.port === "1234"
  } catch {
    return /127\.0\.0\.1:1234|localhost:1234/.test(baseUrl)
  }
}

/** Parse the `/api/v0/models` payload (`{ data: [...] }`). Tolerant by design. */
export function parseLmStudioModels(payload: unknown): LmStudioModelState[] {
  const data = (payload as { data?: unknown })?.data
  if (!Array.isArray(data)) return []
  const out: LmStudioModelState[] = []
  for (const raw of data) {
    if (!raw || typeof raw !== "object") continue
    const entry = raw as Record<string, unknown>
    if (typeof entry.id !== "string" || !entry.id) continue
    const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined)
    out.push({
      id: entry.id,
      loaded: entry.state === "loaded",
      maxContextLength: num(entry.max_context_length),
      loadedContextLength: num(entry.loaded_context_length),
    })
  }
  return out
}

export function mergeLmStudioState(
  models: string[],
  tables: GrokModelTable[],
  lmModels: LmStudioModelState[],
): GrokBuildModelInfo[] {
  const lmById = new Map(lmModels.map((entry) => [entry.id, entry]))
  return models.map((id) => {
    const table = tables.find((entry) => entry.id === id)
    // The table's `model` is the id LM Studio knows; the catalog id is
    // the desktop/grok-local alias. Try both.
    const lmEntry = (table?.model ? lmById.get(table.model) : undefined) ?? lmById.get(id)
    const isLmStudio = table ? isLmStudioBaseUrl(table.baseUrl) : Boolean(lmEntry)
    if (!isLmStudio) {
      return table?.contextWindow ? { id, contextLength: table.contextWindow } : { id }
    }
    if (!lmEntry) {
      // LM Studio unreachable or doesn't know this id: surface the
      // config-known context, leave `loaded` unknown (never guess).
      return table?.contextWindow
        ? { id, engine: "lmstudio" as const, contextLength: table.contextWindow, maxContextLength: table.contextWindow }
        : { id, engine: "lmstudio" as const }
    }
    return {
      id,
      engine: "lmstudio" as const,
      loaded: lmEntry.loaded,
      contextLength: lmEntry.loadedContextLength ?? lmEntry.maxContextLength ?? table?.contextWindow,
      maxContextLength: lmEntry.maxContextLength ?? table?.contextWindow,
    }
  })
}

/** Compact context label for picker options, e.g. 256000 -> "256k". */
export function formatContextLength(value: number | undefined): string | undefined {
  if (!value || !Number.isFinite(value) || value <= 0) return undefined
  if (value >= 1000) return `${Math.round(value / 1000)}k`
  return String(Math.round(value))
}
