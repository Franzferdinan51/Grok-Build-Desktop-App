/**
 * session-groups — bucket the sessions list into friendly day
 * groups (Pinned / Today / Yesterday / Earlier) for the redesigned
 * sessions home. Pure: the caller supplies `now` so grouping is
 * deterministic and testable. Input order is preserved inside each
 * group (the store already sorts pinned-first, newest-first);
 * pinned sessions are pulled into their own group so a months-old
 * pinned chat does not sit under "Earlier" looking lost.
 */
export type SessionGroupItem = { id: string; updatedAt: number; pinned?: boolean }
export type SessionGroup<T extends SessionGroupItem> = { key: string; label: string; items: T[] }

function startOfDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function groupSessionsByDay<T extends SessionGroupItem>(items: T[], now: number): SessionGroup<T>[] {
  const today = startOfDay(now)
  const yesterday = today - 24 * 60 * 60 * 1000
  const buckets: Record<string, T[]> = { pinned: [], today: [], yesterday: [], earlier: [] }
  for (const item of items) {
    if (item.pinned) buckets.pinned.push(item)
    else if (item.updatedAt >= today) buckets.today.push(item)
    else if (item.updatedAt >= yesterday) buckets.yesterday.push(item)
    else buckets.earlier.push(item)
  }
  const groups: SessionGroup<T>[] = []
  if (buckets.pinned.length) groups.push({ key: "pinned", label: "Pinned", items: buckets.pinned })
  if (buckets.today.length) groups.push({ key: "today", label: "Today", items: buckets.today })
  if (buckets.yesterday.length) groups.push({ key: "yesterday", label: "Yesterday", items: buckets.yesterday })
  if (buckets.earlier.length) groups.push({ key: "earlier", label: "Earlier", items: buckets.earlier })
  return groups
}
