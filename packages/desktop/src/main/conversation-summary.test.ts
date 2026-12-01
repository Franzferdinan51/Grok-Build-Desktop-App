import assert from "node:assert/strict"
import test from "node:test"
import { conversationSummary, previewFromThread } from "./conversation-summary.ts"
import type { StoredChatMessage, StoredChatThread } from "./conversation-store-types.ts"

let seq = 0
const msg = (role: "user" | "assistant", logs: StoredChatMessage["logs"]): StoredChatMessage => ({
  id: `m${++seq}`, role, logs, createdAt: 1,
})
const thread = (messages: StoredChatMessage[]): StoredChatThread => ({
  id: "t1", workspace: "/w", title: "T", createdAt: 1, updatedAt: 2, sessionId: "", messages,
})

test("previewFromThread uses the newest message that carries plain text", () => {
  const t = thread([
    msg("user", [{ kind: "text", content: "first question" }]),
    msg("assistant", [{ kind: "text", content: "first answer" }]),
    msg("user", [{ kind: "text", content: "follow up" }]),
    msg("assistant", [{ kind: "thought", content: "only thinking" }]),
  ])
  assert.equal(previewFromThread(t), "follow up")
})

test("previewFromThread collapses whitespace and newlines", () => {
  const t = thread([msg("assistant", [{ kind: "text", content: "line one\n\n  line   two" }])])
  assert.equal(previewFromThread(t), "line one line two")
})

test("previewFromThread truncates long text with an ellipsis", () => {
  const t = thread([msg("assistant", [{ kind: "text", content: "x".repeat(300) }])])
  const preview = previewFromThread(t) ?? ""
  assert.equal(preview.length, 140)
  assert.ok(preview.endsWith("…"))
})

test("previewFromThread is empty when no message carries text", () => {
  const t = thread([msg("assistant", [{ kind: "thought", content: "hmm" }])])
  assert.equal(previewFromThread(t), "")
  assert.equal(previewFromThread(thread([])), "")
})

test("conversationSummary carries preview, messageCount and failure metadata", () => {
  const t = thread([msg("user", [{ kind: "text", content: "hi" }])])
  t.lastRunFailed = true
  const summary = conversationSummary(t)
  assert.equal(summary.messageCount, 1)
  assert.equal(summary.preview, "hi")
  assert.equal(summary.lastRunFailed, true)
  assert.equal((summary as unknown as { messages?: unknown }).messages, undefined)
})
