/**
 * hunk-patch.ts — Pure unified-diff hunk splitting + single/multi-hunk
 * patch construction (Phase 9/10 Review per-hunk accept/reject).
 *
 * Lives in `shared/` because BOTH sides need it: the React Review panel
 * splits a file diff into hunks to render per-hunk actions, and the main
 * process builds the exact patch it feeds to `git apply` on stdin. The
 * main process always rebuilds the patch from a FRESH `git diff` — a
 * renderer-supplied patch is never trusted.
 *
 * Granularity is WHOLE HUNKS ONLY. A hunk is copied verbatim (header line
 * included), so its `@@ -a,b +c,d @@` counts stay exactly as git computed
 * them — no recount is needed or performed. Hunk splitting (selecting
 * individual lines inside a hunk) would require recounting and context
 * demotion and is deliberately NOT done here.
 *
 * Multiple hunks of the same file may be selected into ONE patch: each
 * hunk header carries absolute line numbers and git apply validates the
 * context of every hunk independently, so verbatim hunks compose. (The
 * Review flow still applies one hunk per IPC call and re-reads the diff
 * between calls — simpler state, same result.)
 */

export type DiffHunk = {
  /** Zero-based position of this hunk in the diff, in file order. */
  index: number
  /** The `@@ -a,b +c,d @@` header line, verbatim. */
  header: string
  /** Body lines of the hunk (context / + / - / "\ No newline" markers). */
  lines: string[]
  adds: number
  dels: number
}

export type SplitDiff = {
  /** Everything before the first hunk: diff --git, index, ---, +++, mode lines. */
  header: string[]
  hunks: DiffHunk[]
}

function splitLines(diff: string): string[] {
  const lines = diff.split("\n")
  // A trailing newline produces one empty final element; it is the line
  // terminator, not a diff line. Drop exactly that one artifact.
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop()
  return lines
}

/** Split a single-file unified diff into its file header + hunks. */
export function splitUnifiedDiff(diff: string): SplitDiff {
  const header: string[] = []
  const hunks: DiffHunk[] = []
  let current: DiffHunk | null = null
  for (const line of splitLines(diff)) {
    if (line.startsWith("@@")) {
      current = { index: hunks.length, header: line, lines: [], adds: 0, dels: 0 }
      hunks.push(current)
      continue
    }
    if (!current) { header.push(line); continue }
    current.lines.push(line)
    // "+++"/"---" file headers live in `header`, never in a hunk body, so
    // a leading +/- here is always a real add/delete. The
    // "\ No newline at end of file" marker starts with "\" and simply
    // stays attached to the line it follows.
    if (line.startsWith("+")) current.adds++
    else if (line.startsWith("-")) current.dels++
  }
  return { header, hunks }
}

/**
 * Build a standalone patch containing the file header plus ONLY the
 * selected hunks (verbatim, in file order). Throws on an empty selection,
 * an out-of-range index, or a diff with no hunks — callers must not feed
 * git a patch this function refused to build.
 */
export function buildHunkPatch(diff: string, selectedIndexes: number[]): string {
  const { header, hunks } = splitUnifiedDiff(diff)
  if (hunks.length === 0) throw new Error("Diff contains no hunks")
  if (header.length === 0) throw new Error("Diff has no file header")
  const unique = [...new Set(selectedIndexes)].sort((a, b) => a - b)
  if (unique.length === 0) throw new Error("No hunks selected")
  for (const index of unique) {
    if (!Number.isInteger(index) || index < 0 || index >= hunks.length) {
      throw new Error(`Hunk index ${index} is out of range (diff has ${hunks.length} hunk${hunks.length === 1 ? "" : "s"})`)
    }
  }
  const out: string[] = [...header]
  for (const index of unique) {
    const hunk = hunks[index]!
    out.push(hunk.header, ...hunk.lines)
  }
  return out.join("\n") + "\n"
}
