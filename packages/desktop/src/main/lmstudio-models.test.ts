import test from "node:test"
import assert from "node:assert/strict"
import { formatContextLength, isLmStudioBaseUrl, mergeLmStudioState, parseLmStudioModels } from "./lmstudio-models.ts"
import type { GrokModelTable } from "./grok-model-tables.ts"

const lmPayload = {
  data: [
    { id: "tess-4.5-26b-a3b-prime-splash", state: "loaded", max_context_length: 1048576, loaded_context_length: 256000 },
    { id: "lfm3-1.7b", state: "not-loaded", max_context_length: 32768 },
    { id: "text-embedding-nomic-embed-text-v1.5", state: "loaded", max_context_length: 2048, loaded_context_length: 2048 },
  ],
}

const tables: GrokModelTable[] = [
  { id: "tess-prime-splash", model: "tess-4.5-26b-a3b-prime-splash", baseUrl: "http://127.0.0.1:1234/v1", contextWindow: 262144 },
  { id: "maya-qwen", model: "qwen", baseUrl: "http://127.0.0.1:8082/v1", contextWindow: 131072 },
]

test("parseLmStudioModels reads state + context fields and skips junk", () => {
  const parsed = parseLmStudioModels(lmPayload)
  assert.equal(parsed.length, 3)
  assert.deepEqual(parsed[0], { id: "tess-4.5-26b-a3b-prime-splash", loaded: true, maxContextLength: 1048576, loadedContextLength: 256000 })
  assert.equal(parsed[1]?.loaded, false)
  assert.deepEqual(parseLmStudioModels(null), [])
  assert.deepEqual(parseLmStudioModels({ data: "nope" }), [])
})

test("isLmStudioBaseUrl matches only the local :1234 endpoint", () => {
  assert.equal(isLmStudioBaseUrl("http://127.0.0.1:1234/v1"), true)
  assert.equal(isLmStudioBaseUrl("http://localhost:1234/v1"), true)
  assert.equal(isLmStudioBaseUrl("http://127.0.0.1:8086/v1"), false)
  assert.equal(isLmStudioBaseUrl("https://integrate.api.nvidia.com/v1"), false)
  assert.equal(isLmStudioBaseUrl(undefined), false)
})

test("merge resolves aliases through the model table and prefers loaded context", () => {
  const merged = mergeLmStudioState(["tess-prime-splash", "maya-qwen", "lfm3-1.7b", "mystery"], tables, parseLmStudioModels(lmPayload))
  const byId = new Map(merged.map((entry) => [entry.id, entry]))
  // Alias -> LM Studio id, loaded, effective context = loaded_context_length.
  assert.deepEqual(byId.get("tess-prime-splash"), { id: "tess-prime-splash", engine: "lmstudio", loaded: true, contextLength: 256000, maxContextLength: 1048576 })
  // Non-LM endpoint: no loaded state, config context only.
  assert.deepEqual(byId.get("maya-qwen"), { id: "maya-qwen", contextLength: 131072 })
  // No table, direct LM Studio id match.
  assert.deepEqual(byId.get("lfm3-1.7b"), { id: "lfm3-1.7b", engine: "lmstudio", loaded: false, contextLength: 32768, maxContextLength: 32768 })
  // Unknown model: bare entry, nothing invented.
  assert.deepEqual(byId.get("mystery"), { id: "mystery" })
})

test("merge with LM Studio unreachable leaves loaded unknown, keeps config context", () => {
  const merged = mergeLmStudioState(["tess-prime-splash"], tables, [])
  assert.deepEqual(merged[0], { id: "tess-prime-splash", engine: "lmstudio", contextLength: 262144, maxContextLength: 262144 })
  assert.equal(merged[0]?.loaded, undefined)
})

test("formatContextLength compacts thousands", () => {
  assert.equal(formatContextLength(256000), "256k")
  assert.equal(formatContextLength(2048), "2k")
  assert.equal(formatContextLength(512), "512")
  assert.equal(formatContextLength(undefined), undefined)
})
