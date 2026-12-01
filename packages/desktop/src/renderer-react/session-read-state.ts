/**
 * session-read-state.ts — reading reminders for the sessions list
 * (DeepSeek Harness study, pattern P10).
 *
 * DSH derives "unread" in the client from data the session list
 * already has: a session is unread when its latest activity is newer
 * than the point the user last acknowledged, and it is not the
 * session currently open. No server flag, no schema change — just a
 * per-session watermark kept in the UI store.
 *
 * First-run rule: with no stored watermarks, everything is seeded as
 * read at the current list state, so the feature never opens with a
 * wall of dots for history the user has already lived through.
 */

export type ReadMarks = Record<string, number>

export type SessionStamp = { id: string; updatedAt: number }

/** Unread = activity after the acknowledged point, in a session
 *  other than the one on screen. */
export function isSessionUnread(summary: SessionStamp, marks: ReadMarks, activeId: string | null): boolean {
  if (summary.id === activeId) return false
  return summary.updatedAt > (marks[summary.id] ?? 0)
}

/** Raise a session's watermark. Returns the SAME object when nothing
 *  changed, so callers can skip the persistence write. */
export function markSessionRead(marks: ReadMarks, id: string, updatedAt: number): ReadMarks {
  if ((marks[id] ?? 0) >= updatedAt) return marks
  return { ...marks, [id]: updatedAt }
}

/** Baseline for a first run: every listed session acknowledged at
 *  its current updatedAt. */
export function seedReadMarks(summaries: SessionStamp[]): ReadMarks {
  const marks: ReadMarks = {}
  for (const s of summaries) marks[s.id] = s.updatedAt
  return marks
}
