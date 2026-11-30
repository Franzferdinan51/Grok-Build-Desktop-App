import test from "node:test"
import assert from "node:assert/strict"
import { updateScheduleById, withScheduleFinishPatch, withScheduleRunningPatch, withScheduleUpdatePatch } from "./scheduled-tasks-utils.ts"

const task = { id: "s1", name: "Nightly", prompt: "test", cwd: "/repo", enabled: true, runAt: 100, nextRunAt: 100, repeatMinutes: 60, lastRunId: "run-1", lastThreadId: "thread-1" }

test("scheduled task patches expose running and failed detail without losing repeat timing", () => {
  const running = withScheduleRunningPatch(task, true)
  assert.equal(running.running, true)
  const finished = withScheduleFinishPatch(running, "failed", 200, "thread-1", "run-1")
  const final = withScheduleRunningPatch(finished, false, "provider unavailable")
  assert.equal(final.running, false)
  assert.equal(final.lastStatus, "failed")
  assert.equal(final.lastError, "provider unavailable")
  assert.equal(final.nextRunAt, 3_600_200)
  assert.equal(final.lastRunId, "run-1")
  assert.equal(final.lastThreadId, "thread-1")
})

test("schedule update patches only the edited fields and preserves id and run bookkeeping", () => {
  const patched = withScheduleUpdatePatch(task, { name: "  Morning  ", prompt: "new prompt" })
  assert.equal(patched.id, "s1")
  assert.equal(patched.name, "Morning")
  assert.equal(patched.prompt, "new prompt")
  assert.equal(patched.cwd, "/repo")
  assert.equal(patched.runAt, 100)
  assert.equal(patched.nextRunAt, 100)
  assert.equal(patched.repeatMinutes, 60)
  assert.equal(patched.lastRunId, "run-1")
  assert.equal(patched.lastThreadId, "thread-1")
  assert.equal(task.name, "Nightly")
})

test("schedule update reschedules nextRunAt only when runAt is edited", () => {
  const moved = withScheduleUpdatePatch(task, { runAt: 500 })
  assert.equal(moved.runAt, 500)
  assert.equal(moved.nextRunAt, 500)
  const renamed = withScheduleUpdatePatch({ ...task, nextRunAt: 999 }, { name: "Renamed" })
  assert.equal(renamed.nextRunAt, 999)
})

test("schedule update clears model on blank and makes repeat of zero one-shot", () => {
  const withModel = withScheduleUpdatePatch(task, { model: "  grok-4  " })
  assert.equal(withModel.model, "grok-4")
  assert.equal(withScheduleUpdatePatch(withModel, { model: " " }).model, undefined)
  assert.equal(withScheduleUpdatePatch(task, { repeatMinutes: 0 }).repeatMinutes, undefined)
  assert.equal(withScheduleUpdatePatch(task, { repeatMinutes: 15 }).repeatMinutes, 15)
  assert.equal(withScheduleUpdatePatch(task, { enabled: false }).enabled, false)
})

test("schedule update rejects blank required fields and invalid timing like create does", () => {
  assert.throws(() => withScheduleUpdatePatch(task, { name: "  " }), /Name, prompt, and workspace are required/)
  assert.throws(() => withScheduleUpdatePatch(task, { prompt: "" }), /Name, prompt, and workspace are required/)
  assert.throws(() => withScheduleUpdatePatch(task, { cwd: " " }), /Name, prompt, and workspace are required/)
  assert.throws(() => withScheduleUpdatePatch(task, { runAt: Number.NaN }), /A valid run time is required/)
  assert.throws(() => withScheduleUpdatePatch(task, { repeatMinutes: -5 }), /Repeat minutes must be zero or greater/)
})

test("schedule update by id patches the matching task and rejects unknown ids", () => {
  const other = { ...task, id: "s2", name: "Other" }
  const updated = updateScheduleById([task, other], "s2", { name: "Renamed" })
  assert.equal(updated[0].name, "Nightly")
  assert.equal(updated[1].name, "Renamed")
  assert.throws(() => updateScheduleById([task], "missing", { name: "x" }), /Schedule not found: missing/)
})
