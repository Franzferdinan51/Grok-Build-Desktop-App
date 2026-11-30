/**
 * diff-parse.ts — small hand parser for unified diffs (Phase 3 Review).
 * Classifies each line and totals +/- counts. Pure, unit-tested; it does
 * not try to be a full patch engine — rendering + counts only.
 */
export type DiffLineKind = "add" | "del" | "hunk" | "meta" | "context"
export type DiffLine = { kind: DiffLineKind; text: string }
export type ParsedDiff = { lines: DiffLine[]; adds: number; dels: number }

export function parseUnifiedDiff(diff: string): ParsedDiff {
  const lines: DiffLine[] = []
  let adds = 0
  let dels = 0
  for (const raw of diff.split("\n")) {
    if (raw.startsWith("@@")) { lines.push({ kind: "hunk", text: raw }); continue }
    if (/^(diff --git|index |--- |\+\+\+ |new file|deleted file|rename |similarity )/.test(raw)) { lines.push({ kind: "meta", text: raw }); continue }
    if (raw.startsWith("+")) { lines.push({ kind: "add", text: raw }); adds++; continue }
    if (raw.startsWith("-")) { lines.push({ kind: "del", text: raw }); dels++; continue }
    lines.push({ kind: "context", text: raw })
  }
  // The synthetic untracked-file diff from main starts with ---/+++ headers;
  // those two meta lines were classified meta above, so counts stay honest.
  return { lines, adds, dels }
}
