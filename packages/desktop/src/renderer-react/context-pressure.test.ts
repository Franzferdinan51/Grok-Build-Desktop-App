import { test } from "node:test"
import assert from "node:assert/strict"
import { contextPressure } from "./context-pressure.ts"

test("pressure is the last prompt size over the model window", () => {
  const p = contextPressure({ inputTokens: 64_000 }, 256_000)
  assert.deepEqual(p, { lastPromptTokens: 64_000, contextWindow: 256_000, ratio: 0.25 })
})

test("absent when either number is unknown — never estimated", () => {
  assert.equal(contextPressure(null, 256_000), null)
  assert.equal(contextPressure(undefined, 256_000), null)
  assert.equal(contextPressure({}, 256_000), null)
  assert.equal(contextPressure({ outputTokens: 500 }, 256_000), null)
  assert.equal(contextPressure({ inputTokens: 100 }, undefined), null)
  assert.equal(contextPressure({ inputTokens: 100 }, 0), null)
})

test("ratio clamps at 1 when a prompt exceeds the nominal window", () => {
  const p = contextPressure({ inputTokens: 300_000 }, 256_000)
  assert.equal(p?.ratio, 1)
})
