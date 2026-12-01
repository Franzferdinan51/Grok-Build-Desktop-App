import type { StoredChatSummary, StoredChatThread } from "./conversation-store-types.ts"

const PREVIEW_LIMIT = 140

/**
 * One-line preview of the last exchange for the sessions list: the
 * newest message that carries plain text, whitespace-collapsed.
 * Returns "" when nothing carries text (the row then simply shows
 * no preview line) — the summary always carries the key so upgraded
 * sidecars are recognisable.
 */
export function previewFromThread(thread: StoredChatThread): string {
  for (let i = thread.messages.length - 1; i >= 0; i--) {
    const text = thread.messages[i].logs.find((l) => l.kind === "text")?.content ?? ""
    const flat = text.replace(/\s+/g, " ").trim()
    if (flat) return flat.length > PREVIEW_LIMIT ? `${flat.slice(0, PREVIEW_LIMIT - 1)}…` : flat
  }
  return ""
}

export function conversationSummary(thread: StoredChatThread): StoredChatSummary {
  const { messages, ...metadata } = thread
  return { ...metadata, messageCount: messages.length, preview: previewFromThread(thread) }
}
