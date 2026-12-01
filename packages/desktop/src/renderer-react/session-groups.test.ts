import { test } from "node:test"
import assert from "node:assert/strict"
import { groupSessionsByDay } from "./session-groups.ts"

// Fixed "now": 2026-12-01 15:00 local.
const now = new Date(2026, 11, 1, 15, 0, 0).getTime()
const at = (dayOffset: number, hour: number) => new Date(2026, 11, 1 + dayOffset, hour, 0, 0).getTime()

test("groupSessionsByDay buckets by calendar day, newest groups first", () => {
  const groups = groupSessionsByDay([
    { id: "a", updatedAt: at(0, 9) },
    { id: "b", updatedAt: at(0, 0) + 1 }, // just after midnight today
    { id: "c", updatedAt: at(-1, 23) },
    { id: "d", updatedAt: at(-5, 12) },
  ], now)
  assert.deepEqual(groups.map((g) => g.key), ["today", "yesterday", "earlier"])
  assert.deepEqual(groups[0].items.map((i) => i.id), ["a", "b"])
  assert.deepEqual(groups[1].items.map((i) => i.id), ["c"])
  assert.deepEqual(groups[2].items.map((i) => i.id), ["d"])
})

test("groupSessionsByDay pulls pinned sessions into their own group regardless of age", () => {
  const groups = groupSessionsByDay([
    { id: "p", updatedAt: at(-30, 8), pinned: true },
    { id: "a", updatedAt: at(0, 9) },
  ], now)
  assert.deepEqual(groups.map((g) => g.key), ["pinned", "today"])
  assert.equal(groups[0].label, "Pinned")
})

test("groupSessionsByDay omits empty groups and handles an empty list", () => {
  assert.deepEqual(groupSessionsByDay([], now), [])
  const groups = groupSessionsByDay([{ id: "x", updatedAt: now - 60 * 60 * 1000 }], now)
  assert.equal(groups.length, 1)
  assert.equal(groups[0].key, "today")
})

test("groupSessionsByDay preserves input order inside a group", () => {
  const groups = groupSessionsByDay([
    { id: "first", updatedAt: at(0, 14) },
    { id: "second", updatedAt: at(0, 8) },
  ], now)
  assert.deepEqual(groups[0].items.map((i) => i.id), ["first", "second"])
})
