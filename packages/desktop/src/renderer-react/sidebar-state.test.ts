import { test } from "node:test"
import assert from "node:assert/strict"
import { initialSidebarState, sidebarReducer } from "./sidebar-state.ts"

test("initial state: open on wide, auto-collapsed on narrow", () => {
  assert.deepEqual(initialSidebarState(false), { open: true, autoCollapsed: false })
  assert.deepEqual(initialSidebarState(true), { open: false, autoCollapsed: true })
})

test("toggle flips and clears the auto-collapse memory", () => {
  assert.deepEqual(sidebarReducer({ open: true, autoCollapsed: false }, "toggle"), { open: false, autoCollapsed: false })
  assert.deepEqual(sidebarReducer({ open: false, autoCollapsed: true }, "toggle"), { open: true, autoCollapsed: false })
})

test("narrow collapses an open sidebar and remembers; wide restores it", () => {
  const collapsed = sidebarReducer({ open: true, autoCollapsed: false }, "narrow")
  assert.deepEqual(collapsed, { open: false, autoCollapsed: true })
  assert.deepEqual(sidebarReducer(collapsed, "wide"), { open: true, autoCollapsed: false })
})

test("narrow is a no-op when already closed; wide is a no-op without auto-collapse", () => {
  const closed = { open: false, autoCollapsed: false }
  assert.equal(sidebarReducer(closed, "narrow"), closed)
  assert.equal(sidebarReducer(closed, "wide"), closed)
})

test("manual close before narrowing stays closed when widening", () => {
  const manuallyClosed = sidebarReducer({ open: true, autoCollapsed: false }, "toggle")
  const narrowed = sidebarReducer(manuallyClosed, "narrow")
  assert.deepEqual(sidebarReducer(narrowed, "wide"), { open: false, autoCollapsed: false })
})
