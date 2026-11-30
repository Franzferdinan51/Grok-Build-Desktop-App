/**
 * composer-mentions — pure @-file-mention logic for the React composer
 * (Phase 2 remainder, item 4). The component owns the DOM (textarea,
 * dropdown, workspace file list IPC); everything testable lives here.
 */

export type MentionQuery = { start: number; query: string }

/**
 * If the caret sits inside an @-token (an `@` at the start of the text
 * or right after whitespace, followed by non-whitespace up to the
 * caret), return where the token starts and the partial path typed.
 */
export function findMentionQuery(text: string, caret: number): MentionQuery | null {
  const upto = text.slice(0, caret)
  const match = upto.match(/(?:^|\s)@([^\s@]*)$/)
  if (!match) return null
  return { start: caret - match[1].length - 1, query: match[1] }
}

/** Replace the @-token at `start..caret` with `@<path> ` and report the new caret. */
export function applyMention(text: string, start: number, caret: number, path: string): { text: string; caret: number } {
  const insertion = `@${path} `
  return { text: text.slice(0, start) + insertion + text.slice(caret), caret: start + insertion.length }
}

/** Case-insensitive substring filter over workspace-relative paths, capped. */
export function filterMentionFiles(files: string[], query: string, limit = 8): string[] {
  const q = query.toLowerCase()
  const hits = q ? files.filter((f) => f.toLowerCase().includes(q)) : files
  return hits.slice(0, limit)
}
