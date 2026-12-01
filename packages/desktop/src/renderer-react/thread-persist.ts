/**
 * thread-persist — build a StoredChatThread from the React Agents
 * window's live transcript so React-originated runs land in the same
 * conversation store the Solid UI uses (Phase 2 remainder, item 2).
 *
 * Pure: the caller supplies ids/time and performs the actual
 * `conversations.save` IPC. Log kinds the store doesn't know
 * (phase/plan/tool/usage cards) are preserved as text so nothing the
 * user saw is silently dropped on reload.
 */
import type { StoredChatThread } from "../preload/index"

export type LiveLog = { kind: string; content: string }
export type LiveMessage = { role: "user" | "assistant"; logs: LiveLog[]; id?: string; createdAt?: number }

const STORE_KINDS = new Set(["text", "thought", "error"])

export function threadTitleFromMessages(messages: LiveMessage[]): string {
  const firstUser = messages.find((m) => m.role === "user")
  const line = firstUser?.logs.find((l) => l.kind === "text")?.content.split(/\r?\n/).find((l) => l.trim())?.trim() ?? ""
  return line ? line.slice(0, 80) : "New chat"
}

/** The sessions list shows a failure marker at a glance: the last
 *  assistant turn counts as failed when it carries an error log —
 *  the same signal the turn footer uses. Undefined when the turn
 *  succeeded (or there is no assistant turn), so a later good run
 *  clears the marker on the next save. */
export function lastTurnFailed(messages: LiveMessage[]): boolean | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== "assistant") continue
    return messages[i].logs.some((l) => l.kind === "error") ? true : undefined
  }
  return undefined
}

export function buildThreadFromLive(input: {
  id: string
  existing?: StoredChatThread | null
  workspace: string
  model?: string
  sessionId?: string
  messages: LiveMessage[]
  now: number
  createId: () => string
}): StoredChatThread {
  const { existing } = input
  return {
    id: input.id,
    workspace: input.workspace,
    title: existing?.title && existing.title !== "New chat" ? existing.title : threadTitleFromMessages(input.messages),
    createdAt: existing?.createdAt ?? input.now,
    updatedAt: input.now,
    messages: input.messages.map((m) => ({
      id: m.id ?? input.createId(),
      role: m.role,
      logs: m.logs.map((l) => ({
        kind: (STORE_KINDS.has(l.kind) ? l.kind : "text") as "text" | "thought" | "error",
        content: l.content,
      })),
      createdAt: m.createdAt ?? input.now,
    })),
    sessionId: input.sessionId || existing?.sessionId || "",
    model: input.model || existing?.model,
    pinned: existing?.pinned,
    archived: existing?.archived,
    sessionStatus: (input.sessionId || existing?.sessionId) ? "resumable" : (existing?.sessionStatus ?? "new"),
    lastRunFailed: lastTurnFailed(input.messages),
  }
}
