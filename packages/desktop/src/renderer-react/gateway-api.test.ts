import assert from "node:assert/strict"
import test from "node:test"
import { appEventToBackendEvents, permissionEventToRequest } from "./gateway-api.ts"
import type { AppEvent } from "../../../types/src/index"

const env = { runId: "r1", sessionId: "s1", seq: 3, ts: 42 }

test("appEventToBackendEvents: text/thought deltas", () => {
  const text = appEventToBackendEvents({ ...env, type: "text.delta", payload: { text: "hi" } } as AppEvent)
  assert.deepEqual(text, [{ runId: "r1", sessionId: "s1", type: "text", data: "hi" }])
  const thought = appEventToBackendEvents({ ...env, type: "thought.delta", payload: { text: "hmm" } } as AppEvent)
  assert.equal(thought[0].type, "thought")
})

test("appEventToBackendEvents: run.state terminal mapping", () => {
  const done = appEventToBackendEvents({ ...env, type: "run.state", payload: { state: "completed" } } as AppEvent)
  assert.deepEqual(done.map((e) => e.type), ["end"])
  const failed = appEventToBackendEvents({ ...env, type: "run.state", payload: { state: "failed", error: "boom" } } as AppEvent)
  assert.deepEqual(failed.map((e) => e.type), ["error", "end"])
  assert.equal(failed[0].message, "boom")
  const running = appEventToBackendEvents({ ...env, type: "run.state", payload: { state: "running" } } as AppEvent)
  assert.equal(running[0].type, "phase")
})

test("appEventToBackendEvents: plan/tool/usage passthrough shapes", () => {
  const plan = appEventToBackendEvents({ ...env, type: "plan.update", payload: { entries: [{ content: "x", status: "pending" }] } } as AppEvent)
  assert.equal(plan[0].type, "plan")
  const tool = appEventToBackendEvents({ ...env, type: "tool.start", payload: { toolCallId: "t", title: "ls" } } as AppEvent)
  assert.equal(tool[0].type, "tool-update")
  const usage = appEventToBackendEvents({ ...env, type: "usage.update", payload: { inputTokens: 5 } } as AppEvent)
  assert.equal(usage[0].type, "usage")
})

test("permissionEventToRequest: maps options, ignores other events", () => {
  const req = permissionEventToRequest({
    ...env, type: "permission.request",
    payload: { requestId: "q1", title: "Run shell?", options: [{ optionId: "o1", name: "Allow", kind: "allow_once" }] },
  } as AppEvent)
  assert.equal(req?.requestId, "q1")
  assert.equal(req?.runId, "r1")
  assert.deepEqual(req?.options, [{ optionId: "o1", name: "Allow", kind: "allow_once" }])
  assert.equal(permissionEventToRequest({ ...env, type: "text.delta", payload: { text: "x" } } as AppEvent), null)
})
