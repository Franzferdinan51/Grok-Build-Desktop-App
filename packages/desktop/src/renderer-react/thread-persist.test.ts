import test from "node:test"
import assert from "node:assert/strict"
import { buildThreadFromLive, threadTitleFromMessages, type LiveMessage } from "./thread-persist.ts"

const messages: LiveMessage[] = [
  { role: "user", logs: [{ kind: "text", content: "fix the parser\nwith care" }] },
  { role: "assistant", logs: [
    { kind: "thought", content: "thinking…" },
    { kind: "plan", content: "[{\"content\":\"step\"}]" },
    { kind: "text", content: "done" },
  ] },
]

test("buildThreadFromLive produces a store-shaped thread with title from first user line", () => {
  let n = 0
  const thread = buildThreadFromLive({
    id: "thread-1", workspace: "/ws", model: "lfm3-1.7b", sessionId: "sess-9",
    messages, now: 5000, createId: () => `msg-${++n}`,
  })
  assert.equal(thread.id, "thread-1")
  assert.equal(thread.title, "fix the parser")
  assert.equal(thread.sessionId, "sess-9")
  assert.equal(thread.sessionStatus, "resumable")
  assert.equal(thread.messages.length, 2)
  assert.equal(thread.messages[0]?.id, "msg-1")
  // plan card logs are preserved as text; known kinds pass through.
  assert.deepEqual(thread.messages[1]?.logs.map((l) => l.kind), ["thought", "text", "text"])
})

test("buildThreadFromLive preserves existing thread metadata and message ids", () => {
  const existing = {
    id: "thread-1", workspace: "/ws", title: "Kept title", createdAt: 100, updatedAt: 200,
    messages: [], sessionId: "old", pinned: true, sessionStatus: "resumable" as const,
  }
  const thread = buildThreadFromLive({
    id: "thread-1", existing, workspace: "/ws",
    messages: [{ role: "user", id: "m-1", createdAt: 300, logs: [{ kind: "text", content: "hi" }] }],
    now: 9000, createId: () => "unused",
  })
  assert.equal(thread.title, "Kept title")
  assert.equal(thread.createdAt, 100)
  assert.equal(thread.pinned, true)
  assert.equal(thread.messages[0]?.id, "m-1")
  assert.equal(thread.messages[0]?.createdAt, 300)
})

test("threadTitleFromMessages falls back to New chat", () => {
  assert.equal(threadTitleFromMessages([]), "New chat")
  assert.equal(threadTitleFromMessages([{ role: "assistant", logs: [{ kind: "text", content: "x" }] }]), "New chat")
})

test("buildThreadFromLive marks lastRunFailed when the last assistant turn has an error log", () => {
  const failed = buildThreadFromLive({
    id: "t", workspace: "/ws", messages: [
      { role: "user", logs: [{ kind: "text", content: "go" }] },
      { role: "assistant", logs: [{ kind: "error", content: "boom" }] },
    ], now: 1, createId: () => "m",
  })
  assert.equal(failed.lastRunFailed, true)
  const ok = buildThreadFromLive({
    id: "t", workspace: "/ws", messages: [
      { role: "user", logs: [{ kind: "text", content: "go" }] },
      { role: "assistant", logs: [{ kind: "error", content: "boom" }] },
      { role: "user", logs: [{ kind: "text", content: "retry" }] },
      { role: "assistant", logs: [{ kind: "text", content: "fixed" }] },
    ], now: 2, createId: () => "m",
  })
  assert.equal(ok.lastRunFailed, undefined)
})
