import { test } from "node:test"
import assert from "node:assert/strict"
import { isSessionUnread, markSessionRead, seedReadMarks } from "./session-read-state.ts"

test("unread when activity is newer than the watermark", () => {
  assert.equal(isSessionUnread({ id: "a", updatedAt: 200 }, { a: 100 }, null), true)
  assert.equal(isSessionUnread({ id: "a", updatedAt: 100 }, { a: 100 }, null), false)
  assert.equal(isSessionUnread({ id: "a", updatedAt: 50 }, { a: 100 }, null), false)
})

test("a session with no watermark and real activity is unread", () => {
  assert.equal(isSessionUnread({ id: "new", updatedAt: 10 }, {}, null), true)
})

test("the open session is never unread, however new its activity", () => {
  assert.equal(isSessionUnread({ id: "a", updatedAt: 999 }, {}, "a"), false)
})

test("markSessionRead raises the watermark and is identity-stable when unchanged", () => {
  const before = { a: 100 }
  const after = markSessionRead(before, "a", 250)
  assert.deepEqual(after, { a: 250 })
  assert.equal(markSessionRead(after, "a", 200), after)
  assert.equal(markSessionRead(after, "a", 250), after)
})

test("seedReadMarks acknowledges the whole list at its current state", () => {
  const marks = seedReadMarks([
    { id: "a", updatedAt: 5 },
    { id: "b", updatedAt: 9 },
  ])
  assert.deepEqual(marks, { a: 5, b: 9 })
  assert.equal(isSessionUnread({ id: "a", updatedAt: 5 }, marks, null), false)
  assert.equal(isSessionUnread({ id: "a", updatedAt: 6 }, marks, null), true)
})
