/**
 * provider-moa-settings.ts — Pure form logic for the React Settings
 * panel's provider-secret and Mixture-of-Agents (MoA) editing.
 *
 * Ported from the classic (Solid) UI so both shells drive the SAME IPC
 * and the SAME persisted state:
 *   - Secrets/endpoints: window.api.providerSecrets.{list,save,
 *     saveSettings,remove} + window.api.providers.{add,remove}
 *     (main: model-secrets.ts, safeStorage-encrypted; the list IPC
 *     carries a `configured` boolean only — secret values are never
 *     returned to the renderer, never stored here, never logged).
 *   - MoA: window.api.store keys from the classic renderer's
 *     store-keys.ts (moa.*), consumed at run time by both shells.
 *
 * Everything in this module is pure (draft state -> IPC payload,
 * validation, clamping) so it can be unit-tested without Electron
 * and without any real secret.
 */

import type { ProviderSecret } from "../preload"

export type MoaEffort = "low" | "medium" | "high"

/** Store keys, byte-identical to the classic renderer's STORE_KEYS. */
export const MOA_STORE_KEYS = {
  enabled: "moa.enabled",
  candidates: "moa.candidates",
  referenceModels: "moa.referenceModels",
  aggregatorModel: "moa.aggregatorModel",
  referenceEffort: "moa.referenceEffort",
  aggregatorEffort: "moa.aggregatorEffort",
  referenceTokenBudget: "moa.referenceTokenBudget",
} as const

/** Reference-agent counts the classic MoA form offers. */
export const MOA_CANDIDATE_COUNTS = [2, 3, 4, 5, 6, 8] as const

export const MOA_EFFORTS = ["low", "medium", "high"] as const

export type MoaSettings = {
  enabled: boolean
  candidates: number
  referenceModels: string[]
  aggregatorModel: string
  referenceEffort: MoaEffort
  aggregatorEffort: MoaEffort
  referenceTokenBudget: number
}

/** Classic defaults (App.tsx signal initialisers + SettingsPanel). */
export const DEFAULT_MOA_SETTINGS: MoaSettings = {
  enabled: false,
  candidates: 3,
  referenceModels: [],
  aggregatorModel: "",
  referenceEffort: "medium",
  aggregatorEffort: "high",
  referenceTokenBudget: 600,
}

/** Classic clamp: Math.min(8, Math.max(2, value || 3)). */
export function clampMoaCandidates(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : 0
  return Math.min(8, Math.max(2, n || 3))
}

/** Classic clamp: Math.min(2000, Math.max(200, value || 600)). */
export function clampMoaReferenceBudget(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 0
  return Math.min(2000, Math.max(200, n || 600))
}

function asEffort(value: unknown, fallback: MoaEffort): MoaEffort {
  return value === "low" || value === "medium" || value === "high" ? value : fallback
}

/**
 * Normalise raw store values into a MoaSettings, mirroring the classic
 * loader (App.tsx): candidates/budget clamped, saved reference models
 * capped at 8, and empty reference/aggregator slots fall back to the
 * catalog default model.
 */
export function normalizeMoaSettings(
  raw: Partial<Record<keyof MoaSettings, unknown>>,
  fallbackModel = "",
): MoaSettings {
  const candidates = clampMoaCandidates(raw.candidates)
  const saved = Array.isArray(raw.referenceModels)
    ? raw.referenceModels.filter((m): m is string => typeof m === "string").slice(0, 8)
    : []
  return {
    enabled: raw.enabled === true,
    candidates,
    referenceModels: saved.length ? saved : Array.from({ length: candidates }, () => fallbackModel),
    aggregatorModel: typeof raw.aggregatorModel === "string" && raw.aggregatorModel ? raw.aggregatorModel : fallbackModel,
    referenceEffort: asEffort(raw.referenceEffort, DEFAULT_MOA_SETTINGS.referenceEffort),
    aggregatorEffort: asEffort(raw.aggregatorEffort, DEFAULT_MOA_SETTINGS.aggregatorEffort),
    referenceTokenBudget: clampMoaReferenceBudget(raw.referenceTokenBudget),
  }
}

/** Set one reference-model slot, returning the next array (classic handler shape). */
export function moaReferenceSlot(settings: MoaSettings, index: number, value: string): string[] {
  const next = [...settings.referenceModels]
  next[index] = value
  return next
}

/** The reference models a run would use: first `candidates` slots. */
export function visibleReferenceModels(settings: MoaSettings): string[] {
  return settings.referenceModels.slice(0, settings.candidates)
}

/** [key, value] pairs to persist for a MoaSettings via window.api.store.set. */
export function moaStoreWrites(settings: MoaSettings): [string, unknown][] {
  return [
    [MOA_STORE_KEYS.enabled, settings.enabled],
    [MOA_STORE_KEYS.candidates, settings.candidates],
    [MOA_STORE_KEYS.referenceModels, settings.referenceModels],
    [MOA_STORE_KEYS.aggregatorModel, settings.aggregatorModel],
    [MOA_STORE_KEYS.referenceEffort, settings.referenceEffort],
    [MOA_STORE_KEYS.aggregatorEffort, settings.aggregatorEffort],
    [MOA_STORE_KEYS.referenceTokenBudget, settings.referenceTokenBudget],
  ]
}

// ---------------------------------------------------------------------------
// Provider drafts: endpoint/model text fields seeded from the list IPC,
// plus one transient secret draft per provider.
// ---------------------------------------------------------------------------

export type ProviderDrafts = Record<string, string>

export function draftsFromProviders(providers: ProviderSecret[]): {
  endpointDrafts: ProviderDrafts
  modelDrafts: ProviderDrafts
} {
  return {
    endpointDrafts: Object.fromEntries(providers.map((p) => [p.id, p.baseUrl])),
    modelDrafts: Object.fromEntries(providers.map((p) => [p.id, p.modelId])),
  }
}

/**
 * Payload for providerSecrets.save, or null when the draft is blank —
 * the classic saveSecret is a no-op on an empty/whitespace draft.
 * The value is passed through untrimmed, exactly as classic does;
 * main trims and validates.
 */
export function secretSavePayload(drafts: ProviderDrafts, id: string): { id: string; value: string } | null {
  const value = drafts[id]
  if (!value?.trim()) return null
  return { id, value }
}

/**
 * Drafts after a successful secret save: that provider's draft is
 * cleared so the secret does not linger in renderer state (the same
 * discipline as the Telegram token entry). Other drafts are untouched.
 */
export function secretDraftsAfterSubmit(drafts: ProviderDrafts, id: string): ProviderDrafts {
  return { ...drafts, [id]: "" }
}

/** Payload for providerSecrets.saveSettings (classic saveProvider). */
export function providerSettingsPayload(
  endpointDrafts: ProviderDrafts,
  modelDrafts: ProviderDrafts,
  id: string,
): { id: string; baseUrl: string; modelId: string } {
  return { id, baseUrl: endpointDrafts[id] || "", modelId: modelDrafts[id] || "" }
}

/**
 * Renderer-side mirror of main's saveProviderSettings validation
 * (model-secrets.ts) so the form reports the same errors without a
 * round-trip. Returns the error message, or null when valid.
 */
export function validateProviderSettings(baseUrl: string, modelId: string): string | null {
  let url: URL
  try {
    url = new URL(baseUrl.trim())
  } catch {
    return "Provider URL must use HTTP or HTTPS"
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "Provider URL must use HTTP or HTTPS"
  const cleanModel = modelId.trim()
  if (cleanModel && !/^[A-Za-z0-9_./:-]+$/.test(cleanModel)) return "Model ID contains unsupported characters"
  return null
}

export type CustomProviderInput = { label: string; baseUrl: string; modelId: string }

export type CustomProviderValidation =
  | { ok: true; payload: CustomProviderInput }
  | { ok: false; error: string }

/**
 * Renderer-side mirror of main's addCustomProvider validation
 * (model-secrets.ts): name + model ID required, model ID charset,
 * plus the saveProviderSettings URL rule addCustomProvider flows into.
 */
export function validateCustomProvider(input: CustomProviderInput): CustomProviderValidation {
  const payload = { label: input.label.trim(), baseUrl: input.baseUrl.trim(), modelId: input.modelId.trim() }
  if (!payload.label || !payload.modelId) return { ok: false, error: "Provider name and model ID are required" }
  if (!/^[A-Za-z0-9_-]+$/.test(payload.modelId)) return { ok: false, error: "Invalid model ID" }
  const urlError = validateProviderSettings(payload.baseUrl, "")
  if (urlError) return { ok: false, error: urlError }
  return { ok: true, payload }
}

/** Only custom-* providers can be deleted; built-ins cannot (main enforces too). */
export function isCustomProviderId(id: string): boolean {
  return id.startsWith("custom-")
}
