import { test } from "node:test"
import assert from "node:assert/strict"
import {
  clampMoaCandidates,
  clampMoaReferenceBudget,
  draftsFromProviders,
  isCustomProviderId,
  moaReferenceSlot,
  moaStoreWrites,
  MOA_STORE_KEYS,
  normalizeMoaSettings,
  providerSettingsPayload,
  secretDraftsAfterSubmit,
  secretSavePayload,
  validateCustomProvider,
  validateProviderSettings,
  visibleReferenceModels,
  type MoaSettings,
} from "./provider-moa-settings.ts"
import type { ProviderSecret } from "../preload/index.ts"

const provider = (id: string, over: Partial<ProviderSecret> = {}): ProviderSecret => ({
  id,
  label: id,
  envKey: `${id.toUpperCase()}_API_KEY`,
  baseUrl: `https://${id}.example/v1`,
  modelId: "",
  configured: false,
  ...over,
})

test("clampMoaCandidates mirrors the classic 2..8 clamp with 3 as the empty fallback", () => {
  assert.equal(clampMoaCandidates(2), 2)
  assert.equal(clampMoaCandidates(8), 8)
  assert.equal(clampMoaCandidates(1), 2)
  assert.equal(clampMoaCandidates(99), 8)
  assert.equal(clampMoaCandidates(0), 3)
  assert.equal(clampMoaCandidates(undefined), 3)
  assert.equal(clampMoaCandidates("5"), 3)
  assert.equal(clampMoaCandidates(4.9), 4)
})

test("clampMoaReferenceBudget mirrors the classic 200..2000 clamp with 600 fallback", () => {
  assert.equal(clampMoaReferenceBudget(600), 600)
  assert.equal(clampMoaReferenceBudget(50), 200)
  assert.equal(clampMoaReferenceBudget(5000), 2000)
  assert.equal(clampMoaReferenceBudget(0), 600)
  assert.equal(clampMoaReferenceBudget(undefined), 600)
  assert.equal(clampMoaReferenceBudget(Number.NaN), 600)
})

test("normalizeMoaSettings applies classic defaults and catalog fallback", () => {
  const s = normalizeMoaSettings({}, "default-model")
  assert.deepEqual(s, {
    enabled: false,
    candidates: 3,
    referenceModels: ["default-model", "default-model", "default-model"],
    aggregatorModel: "default-model",
    referenceEffort: "medium",
    aggregatorEffort: "high",
    referenceTokenBudget: 600,
  })
})

test("normalizeMoaSettings keeps saved values, caps references at 8 and clamps", () => {
  const refs = Array.from({ length: 12 }, (_, i) => `m${i}`)
  const s = normalizeMoaSettings({
    enabled: true,
    candidates: 42,
    referenceModels: refs,
    aggregatorModel: "agg",
    referenceEffort: "low",
    aggregatorEffort: "bogus",
    referenceTokenBudget: 99999,
  })
  assert.equal(s.enabled, true)
  assert.equal(s.candidates, 8)
  assert.deepEqual(s.referenceModels, refs.slice(0, 8))
  assert.equal(s.aggregatorModel, "agg")
  assert.equal(s.referenceEffort, "low")
  assert.equal(s.aggregatorEffort, "high")
  assert.equal(s.referenceTokenBudget, 2000)
})

test("moaReferenceSlot sets one slot without mutating the original", () => {
  const base: MoaSettings = {
    enabled: true, candidates: 3, referenceModels: ["a", "b", "c"], aggregatorModel: "a",
    referenceEffort: "medium", aggregatorEffort: "high", referenceTokenBudget: 600,
  }
  const next = moaReferenceSlot(base, 1, "z")
  assert.deepEqual(next, ["a", "z", "c"])
  assert.deepEqual(base.referenceModels, ["a", "b", "c"])
  assert.deepEqual(visibleReferenceModels({ ...base, candidates: 2 }), ["a", "b"])
})

test("moaStoreWrites emits the classic moa.* keys in order", () => {
  const writes = moaStoreWrites({
    enabled: true, candidates: 4, referenceModels: ["a"], aggregatorModel: "b",
    referenceEffort: "low", aggregatorEffort: "medium", referenceTokenBudget: 800,
  })
  assert.deepEqual(writes.map(([k]) => k), [
    MOA_STORE_KEYS.enabled, MOA_STORE_KEYS.candidates, MOA_STORE_KEYS.referenceModels,
    MOA_STORE_KEYS.aggregatorModel, MOA_STORE_KEYS.referenceEffort,
    MOA_STORE_KEYS.aggregatorEffort, MOA_STORE_KEYS.referenceTokenBudget,
  ])
  assert.deepEqual(writes[0], ["moa.enabled", true])
  assert.deepEqual(writes[6], ["moa.referenceTokenBudget", 800])
})

test("draftsFromProviders seeds endpoint/model drafts from the list IPC shape", () => {
  const { endpointDrafts, modelDrafts } = draftsFromProviders([
    provider("alpha", { modelId: "a-1" }),
    provider("beta"),
  ])
  assert.deepEqual(endpointDrafts, { alpha: "https://alpha.example/v1", beta: "https://beta.example/v1" })
  assert.deepEqual(modelDrafts, { alpha: "a-1", beta: "" })
})

test("secretSavePayload is null for blank drafts and passes the value through otherwise", () => {
  assert.equal(secretSavePayload({}, "alpha"), null)
  assert.equal(secretSavePayload({ alpha: "" }, "alpha"), null)
  assert.equal(secretSavePayload({ alpha: "   " }, "alpha"), null)
  assert.deepEqual(secretSavePayload({ alpha: "dummy-value" }, "alpha"), { id: "alpha", value: "dummy-value" })
})

test("secretDraftsAfterSubmit clears only the submitted provider's draft", () => {
  const drafts = { alpha: "dummy-value", beta: "other-draft" }
  assert.deepEqual(secretDraftsAfterSubmit(drafts, "alpha"), { alpha: "", beta: "other-draft" })
  assert.equal(drafts.alpha, "dummy-value")
})

test("providerSettingsPayload reads the per-provider drafts with empty-string fallback", () => {
  assert.deepEqual(
    providerSettingsPayload({ alpha: "https://a.example/v1" }, { alpha: "a-1" }, "alpha"),
    { id: "alpha", baseUrl: "https://a.example/v1", modelId: "a-1" },
  )
  assert.deepEqual(providerSettingsPayload({}, {}, "ghost"), { id: "ghost", baseUrl: "", modelId: "" })
})

test("validateProviderSettings mirrors main's URL and model-ID rules", () => {
  assert.equal(validateProviderSettings("https://api.example.com/v1", "my-model"), null)
  assert.equal(validateProviderSettings("http://localhost:1234/v1", ""), null)
  assert.equal(validateProviderSettings("not a url", ""), "Provider URL must use HTTP or HTTPS")
  assert.equal(validateProviderSettings("ftp://example.com", ""), "Provider URL must use HTTP or HTTPS")
  assert.equal(validateProviderSettings("", ""), "Provider URL must use HTTP or HTTPS")
  assert.equal(validateProviderSettings("https://api.example.com/v1", "bad model!"), "Model ID contains unsupported characters")
  assert.equal(validateProviderSettings("https://api.example.com/v1", "org/model:1.0"), null)
})

test("validateCustomProvider mirrors main's addCustomProvider rules", () => {
  assert.deepEqual(
    validateCustomProvider({ label: " Together ", baseUrl: " https://api.example.com/v1 ", modelId: " coding-model " }),
    { ok: true, payload: { label: "Together", baseUrl: "https://api.example.com/v1", modelId: "coding-model" } },
  )
  assert.deepEqual(validateCustomProvider({ label: "", baseUrl: "https://x.example", modelId: "m" }),
    { ok: false, error: "Provider name and model ID are required" })
  assert.deepEqual(validateCustomProvider({ label: "X", baseUrl: "https://x.example", modelId: "" }),
    { ok: false, error: "Provider name and model ID are required" })
  assert.deepEqual(validateCustomProvider({ label: "X", baseUrl: "https://x.example", modelId: "bad/model" }),
    { ok: false, error: "Invalid model ID" })
  assert.deepEqual(validateCustomProvider({ label: "X", baseUrl: "nope", modelId: "m" }),
    { ok: false, error: "Provider URL must use HTTP or HTTPS" })
})

test("isCustomProviderId only matches custom-* providers", () => {
  assert.equal(isCustomProviderId("custom-my-model"), true)
  assert.equal(isCustomProviderId("openrouter"), false)
  assert.equal(isCustomProviderId("lm-studio"), false)
})
