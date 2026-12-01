import { test } from "node:test"
import assert from "node:assert/strict"
import { STATUS_POLL_HIDDEN_MS, STATUS_POLL_VISIBLE_MS, statusPollIntervalMs } from "./poll-policy.ts"

test("visible windows poll at the fresh cadence", () => {
  assert.equal(statusPollIntervalMs(false), STATUS_POLL_VISIBLE_MS)
  assert.equal(STATUS_POLL_VISIBLE_MS, 30_000)
})

test("hidden windows back off at least 4x", () => {
  assert.equal(statusPollIntervalMs(true), STATUS_POLL_HIDDEN_MS)
  assert.ok(STATUS_POLL_HIDDEN_MS >= STATUS_POLL_VISIBLE_MS * 4)
})

test("hidden cadence stays at or under the teardown target (<= 0.35 probes/min)", () => {
  assert.ok(60_000 / STATUS_POLL_HIDDEN_MS <= 0.35)
})
