import { test } from "node:test"
import assert from "node:assert/strict"
import {
  activateTerminalSession,
  activeTerminalSession,
  addTerminalSession,
  closeTerminalSession,
  emptyTerminalTabs,
  markTerminalExited,
  terminalTabLabel,
  type TerminalTabsState,
} from "./terminal-tabs.ts"

function threeTabs(): TerminalTabsState {
  let s = emptyTerminalTabs
  s = addTerminalSession(s, { id: "pty-1", cwd: "/ws", backend: "pty" })
  s = addTerminalSession(s, { id: "pty-2", cwd: "/ws", backend: "pty" })
  s = addTerminalSession(s, { id: "pty-3", cwd: "/ws", backend: "pipe" })
  return s
}

test("addTerminalSession numbers tabs in order and activates the newest", () => {
  const s = threeTabs()
  assert.deepEqual(s.sessions.map((t) => t.title), ["Terminal 1", "Terminal 2", "Terminal 3"])
  assert.deepEqual(s.sessions.map((t) => t.id), ["pty-1", "pty-2", "pty-3"])
  assert.equal(s.activeId, "pty-3")
  assert.equal(activeTerminalSession(s)?.id, "pty-3")
  assert.equal(s.nextNumber, 4)
})

test("addTerminalSession never reuses a number after a close", () => {
  let s = threeTabs()
  s = closeTerminalSession(s, "pty-2")
  s = addTerminalSession(s, { id: "pty-4", cwd: "/ws" })
  assert.deepEqual(s.sessions.map((t) => t.title), ["Terminal 1", "Terminal 3", "Terminal 4"])
  assert.equal(s.activeId, "pty-4")
})

test("addTerminalSession ignores a duplicate pty id", () => {
  const s = threeTabs()
  assert.equal(addTerminalSession(s, { id: "pty-2", cwd: "/ws" }), s)
})

test("closeTerminalSession on a background tab keeps the active tab and order", () => {
  const s = closeTerminalSession(threeTabs(), "pty-1")
  assert.deepEqual(s.sessions.map((t) => t.id), ["pty-2", "pty-3"])
  assert.equal(s.activeId, "pty-3")
})

test("closeTerminalSession on the active tab activates the right neighbour", () => {
  let s = activateTerminalSession(threeTabs(), "pty-2")
  s = closeTerminalSession(s, "pty-2")
  assert.deepEqual(s.sessions.map((t) => t.id), ["pty-1", "pty-3"])
  assert.equal(s.activeId, "pty-3")
})

test("closeTerminalSession on the active last tab falls back to the left neighbour", () => {
  const s = closeTerminalSession(threeTabs(), "pty-3")
  assert.deepEqual(s.sessions.map((t) => t.id), ["pty-1", "pty-2"])
  assert.equal(s.activeId, "pty-2")
})

test("closeTerminalSession on the only tab leaves the empty state", () => {
  let s = addTerminalSession(emptyTerminalTabs, { id: "pty-1", cwd: "/ws" })
  s = closeTerminalSession(s, "pty-1")
  assert.deepEqual(s.sessions, [])
  assert.equal(s.activeId, null)
  assert.equal(activeTerminalSession(s), null)
})

test("closeTerminalSession with an unknown id is a no-op", () => {
  const s = threeTabs()
  assert.equal(closeTerminalSession(s, "nope"), s)
})

test("activateTerminalSession switches tabs and ignores unknown ids", () => {
  const s = threeTabs()
  assert.equal(activateTerminalSession(s, "pty-1").activeId, "pty-1")
  assert.equal(activateTerminalSession(s, "nope"), s)
  assert.equal(activateTerminalSession(s, "pty-3"), s)
})

test("markTerminalExited records the code, updates the label, and is idempotent", () => {
  let s = threeTabs()
  s = markTerminalExited(s, "pty-2", 0)
  const exited = s.sessions.find((t) => t.id === "pty-2")!
  assert.equal(exited.exitCode, 0)
  assert.equal(terminalTabLabel(exited), "Terminal 2 · exited (0)")
  assert.equal(terminalTabLabel(s.sessions[0]!), "Terminal 1")
  assert.equal(markTerminalExited(s, "pty-2", 1), s)
  assert.equal(markTerminalExited(s, "nope", 1), s)
  // Exiting a background tab never steals activation.
  assert.equal(s.activeId, "pty-3")
})

test("markTerminalExited keeps a non-zero code in the label", () => {
  const s = markTerminalExited(threeTabs(), "pty-1", 127)
  assert.equal(terminalTabLabel(s.sessions[0]!), "Terminal 1 · exited (127)")
})
