import assert from "node:assert/strict"
import test from "node:test"
import {
  acpUpdateToEvents, parseClientMessage, parseModelsList, parseSessionsList,
  type EventSink,
} from "./protocol.ts"
import type { AppEvent } from "../../types/src/index.ts"

function makeSink(): { sink: EventSink; events: AppEvent[] } {
  const events: AppEvent[] = []
  const sink: EventSink = { runId: "run-1", sessionId: "sess-1", seq: 0, emit: (e) => events.push(e) }
  return { sink, events }
}

test("parseClientMessage: auth / request / decision shapes", () => {
  assert.deepEqual(parseClientMessage(JSON.stringify({ type: "auth", token: "abc" })), { ok: true, message: { type: "auth", token: "abc" } })
  const req = parseClientMessage(JSON.stringify({ type: "request", id: "1", method: "models" }))
  assert.equal(req.ok, true)
  const dec = parseClientMessage(JSON.stringify({ type: "decision", runId: "r", requestId: "q", outcome: "selected", optionId: "o1" }))
  assert.equal(dec.ok, true)
})

test("parseClientMessage: rejects garbage and unknown methods", () => {
  assert.equal(parseClientMessage("not json").ok, false)
  assert.equal(parseClientMessage(JSON.stringify({ type: "request", id: "1", method: "rm-rf" })).ok, false)
  assert.equal(parseClientMessage(JSON.stringify({ type: "auth" })).ok, false)
  assert.equal(parseClientMessage(JSON.stringify({ type: "nope" })).ok, false)
})

test("acpUpdateToEvents: message/thought chunks become typed deltas with envelopes", () => {
  const { sink } = makeSink()
  const a = acpUpdateToEvents(sink, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "hello" } })
  assert.equal(a.length, 1)
  assert.equal(a[0].type, "text.delta")
  assert.equal(a[0].runId, "run-1")
  assert.equal(a[0].sessionId, "sess-1")
  assert.equal(a[0].seq, 1)
  assert.deepEqual(a[0].payload, { text: "hello" })
  const b = acpUpdateToEvents(sink, { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "hmm" } })
  assert.equal(b[0].type, "thought.delta")
  assert.equal(b[0].seq, 2)
  assert.deepEqual(acpUpdateToEvents(sink, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "" } }), [])
  assert.deepEqual(acpUpdateToEvents(sink, { sessionUpdate: "something_new" }), [])
})

test("acpUpdateToEvents: tool_call / plan / usage mapping", () => {
  const { sink } = makeSink()
  const tool = acpUpdateToEvents(sink, { sessionUpdate: "tool_call", toolCallId: "t1", title: "run shell", kind: "execute" })
  assert.equal(tool[0].type, "tool.start")
  const upd = acpUpdateToEvents(sink, { sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" })
  assert.equal(upd[0].type, "tool.update")
  assert.deepEqual(upd[0].payload, { toolCallId: "t1", status: "completed", content: undefined })
  const plan = acpUpdateToEvents(sink, { sessionUpdate: "plan", entries: [{ content: "step", status: "in_progress", priority: "high" }] })
  assert.equal(plan[0].type, "plan.update")
  assert.deepEqual(plan[0].payload, { entries: [{ content: "step", status: "in_progress", priority: "high" }] })
  const usage = acpUpdateToEvents(sink, { sessionUpdate: "usage_update", used: 10, size: 100 })
  assert.equal(usage[0].type, "usage.update")
})

test("parseModelsList: real grok-local output shape", () => {
  const parsed = parseModelsList([
    "Model 'maya-glm' is using its own API key.",
    "",
    "Default model: tess-4.5-26b-a3b-prime-splash",
    "",
    "Available models:",
    "  - inkling-2-mini-prime-splash",
    "  * tess-4.5-26b-a3b-prime-splash (default)",
    "  - lfm3-1.7b",
  ].join("\n"))
  assert.equal(parsed.defaultModel, "tess-4.5-26b-a3b-prime-splash")
  assert.deepEqual(parsed.models, ["inkling-2-mini-prime-splash", "tess-4.5-26b-a3b-prime-splash", "lfm3-1.7b"])
})

test("parseSessionsList: real grok-local output shape", () => {
  const parsed = parseSessionsList([
    "SESSION ID                            CREATED     UPDATED     STATUS      SUMMARY",
    "01a21f4d-285d-77c3-8d81-6c2f75e4372b  2026-11-27  2026-11-28  local  (no summary)",
    "01a2003a-74c8-74d1-be9f-6a2c61ebfd1b  2026-11-21  2026-11-22  local  You are an expert creative coder.",
  ].join("\n"))
  assert.equal(parsed.length, 2)
  assert.equal(parsed[1].summary, "You are an expert creative coder.")
  assert.equal(parsed[0].status, "local")
})
