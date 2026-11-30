import type { ScheduledGrokTask } from "./store"

/**
 * Pure helpers for the scheduler. Kept in a separate file (no Electron /
 * electron-store imports) so the smoke harness can exercise the exact
 * shipped transformation without bootstrapping the desktop runtime.
 */

/**
 * Bump a task's `nextRunAt` without flipping its `enabled` state.
 *
 * Previously `runScheduleNow` also set `enabled: true`, which silently
 * discarded the user's "Pause" intent when they triggered "Run now" on a
 * paused schedule. After a manual run the post-run `finish()` then reset
 * `enabled` from `repeatMinutes`, so paused one-time tasks silently became
 * paused again on the next tick, but paused repeat tasks with `repeatMinutes`
 * configured would be re-enabled for one tick before the next user pause
 * kicked in. The patch now only touches `nextRunAt` — the user-visible
 * enabled flag stays whatever the user set.
 */
export function withRunNowPatch(task: ScheduledGrokTask, at: number): ScheduledGrokTask {
  return { ...task, nextRunAt: at }
}

/**
 * Apply the post-run `finish()` patch used by `GrokTaskScheduler.finish`
 * here in pure form so it can be exercised from the smoke harness. Sets
 * `lastRunAt`/`lastStatus`, toggles `enabled` to track whether the task
 * should keep firing, and advances `nextRunAt` for repeat tasks.
 */
export function withScheduleFinishPatch(
  task: ScheduledGrokTask,
  status: "completed" | "failed",
  at: number = Date.now(),
  threadId?: string,
  runId?: string,
): ScheduledGrokTask {
  const repeat = task.repeatMinutes && task.repeatMinutes > 0
  return {
    ...task,
    lastRunAt: at,
    lastStatus: status,
    enabled: Boolean(repeat),
    nextRunAt: repeat ? at + (task.repeatMinutes as number) * 60_000 : task.nextRunAt,
    lastThreadId: threadId ?? task.lastThreadId,
    lastRunId: runId ?? task.lastRunId,
  }
}

export function withScheduleRunningPatch(task: ScheduledGrokTask, running: boolean, detail?: string): ScheduledGrokTask {
  return { ...task, running, lastError: running ? undefined : detail }
}

/**
 * Editable fields of a schedule: exactly the fields `addSchedule` accepts at
 * creation (name/prompt/cwd/model/runAt/repeatMinutes) plus `enabled`, which
 * the toggle verb already treats as user-editable. Everything else on the
 * stored task (id, nextRunAt bookkeeping, last-run/status/running fields) is
 * runtime state and is never patchable from an edit.
 */
export type ScheduleUpdate = Partial<Pick<ScheduledGrokTask, "name" | "prompt" | "cwd" | "model" | "runAt" | "repeatMinutes" | "enabled">>

const trimmedRequired = (value: string | undefined, current: string): string => {
  if (value === undefined) return current
  const trimmed = value.trim()
  if (!trimmed) throw new Error("Name, prompt, and workspace are required")
  return trimmed
}

/**
 * Apply an edit-form patch to a stored schedule. Pure: preserves the task id
 * and all run bookkeeping (lastRunAt/lastStatus/lastRunId/lastThreadId/
 * running/lastError). Validation mirrors `addSchedule`: name, prompt and
 * workspace must stay non-empty after trimming. Editing `runAt` reschedules
 * (`nextRunAt` follows it, as at creation); leaving `runAt` out keeps the
 * existing `nextRunAt`. A blank model clears the override; a repeat of 0
 * makes the task one-shot again.
 */
export function withScheduleUpdatePatch(task: ScheduledGrokTask, patch: ScheduleUpdate): ScheduledGrokTask {
  const next: ScheduledGrokTask = { ...task }
  next.name = trimmedRequired(patch.name, task.name)
  next.prompt = trimmedRequired(patch.prompt, task.prompt)
  next.cwd = trimmedRequired(patch.cwd, task.cwd)
  if (patch.model !== undefined) next.model = patch.model.trim() || undefined
  if (patch.repeatMinutes !== undefined) {
    if (!Number.isFinite(patch.repeatMinutes) || patch.repeatMinutes < 0) throw new Error("Repeat minutes must be zero or greater")
    next.repeatMinutes = patch.repeatMinutes > 0 ? patch.repeatMinutes : undefined
  }
  if (patch.runAt !== undefined) {
    if (!Number.isFinite(patch.runAt)) throw new Error("A valid run time is required")
    next.runAt = patch.runAt
    next.nextRunAt = patch.runAt
  }
  if (patch.enabled !== undefined) next.enabled = patch.enabled
  return next
}

/**
 * Patch one schedule in a list by id. Throws a clear error for an unknown id
 * so the IPC caller surfaces it instead of silently dropping the edit.
 */
export function updateScheduleById(tasks: ScheduledGrokTask[], id: string, patch: ScheduleUpdate): ScheduledGrokTask[] {
  if (!tasks.some((task) => task.id === id)) throw new Error(`Schedule not found: ${id}`)
  return tasks.map((task) => (task.id === id ? withScheduleUpdatePatch(task, patch) : task))
}
