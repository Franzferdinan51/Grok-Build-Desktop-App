import { test } from "node:test"
import assert from "node:assert/strict"
import { createLogCoalescer, type FrameScheduler } from "./stream-coalesce.ts"

/** Manual frame scheduler: captures the callback so tests decide
 *  when the "frame" fires, and records cancellations. */
function manualScheduler() {
  let cb: (() => void) | null = null
  let cancels = 0
  const schedule: FrameScheduler = (fn) => {
    cb = fn
    return () => { cancels += 1; cb = null }
  }
  return {
    schedule,
    fire: () => { const f = cb; cb = null; f?.() },
    get cancels() { return cancels },
    get armed() { return cb !== null },
  }
}

test("pushes batch into one apply per frame, in order", () => {
  const sched = manualScheduler()
  const applied: string[][] = []
  const c = createLogCoalescer<string>((items) => applied.push(items), sched.schedule)
  c.push("a")
  c.push("b")
  c.push("c")
  assert.deepEqual(applied, [])
  assert.equal(c.pendingCount(), 3)
  sched.fire()
  assert.deepEqual(applied, [["a", "b", "c"]])
  assert.equal(c.pendingCount(), 0)
})

test("each frame applies only what arrived since the last one", () => {
  const sched = manualScheduler()
  const applied: string[][] = []
  const c = createLogCoalescer<string>((items) => applied.push(items), sched.schedule)
  c.push("a")
  sched.fire()
  c.push("b")
  sched.fire()
  assert.deepEqual(applied, [["a"], ["b"]])
})

test("flushNow applies immediately and disarms the frame", () => {
  const sched = manualScheduler()
  const applied: string[][] = []
  const c = createLogCoalescer<string>((items) => applied.push(items), sched.schedule)
  c.push("x")
  c.flushNow()
  assert.deepEqual(applied, [["x"]])
  assert.equal(sched.cancels, 1)
  assert.equal(sched.armed, false)
  sched.fire() // stale fire is a no-op
  assert.deepEqual(applied, [["x"]])
})

test("flushNow on an empty buffer applies nothing", () => {
  const sched = manualScheduler()
  const applied: string[][] = []
  const c = createLogCoalescer<string>((items) => applied.push(items), sched.schedule)
  c.flushNow()
  assert.deepEqual(applied, [])
})

test("cancelPending drops buffered items without applying", () => {
  const sched = manualScheduler()
  const applied: string[][] = []
  const c = createLogCoalescer<string>((items) => applied.push(items), sched.schedule)
  c.push("gone")
  c.cancelPending()
  assert.equal(c.pendingCount(), 0)
  sched.fire()
  assert.deepEqual(applied, [])
})

test("pushing after a flush schedules a fresh frame", () => {
  const sched = manualScheduler()
  const applied: string[][] = []
  const c = createLogCoalescer<string>((items) => applied.push(items), sched.schedule)
  c.push("a")
  c.flushNow()
  c.push("b")
  assert.equal(sched.armed, true)
  sched.fire()
  assert.deepEqual(applied, [["a"], ["b"]])
})
