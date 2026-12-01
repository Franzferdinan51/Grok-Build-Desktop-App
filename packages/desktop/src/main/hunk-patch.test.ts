import { test } from "node:test"
import assert from "node:assert/strict"
import { buildHunkPatch, splitUnifiedDiff } from "../shared/hunk-patch.ts"

const HEADER = [
  "diff --git a/note.txt b/note.txt",
  "index 1111111..2222222 100644",
  "--- a/note.txt",
  "+++ b/note.txt",
]
const HUNK_1 = [
  "@@ -1,3 +1,3 @@",
  " alpha",
  "-bravo-old",
  "+bravo-new",
  " charlie",
]
const HUNK_2 = [
  "@@ -8,3 +8,4 @@",
  " hotel",
  "-india-old",
  "+india-new",
  "+juliet",
  " kilo",
]
const TWO_HUNK_DIFF = [...HEADER, ...HUNK_1, ...HUNK_2].join("\n") + "\n"

test("splitUnifiedDiff separates the file header from hunks with counts", () => {
  const split = splitUnifiedDiff(TWO_HUNK_DIFF)
  assert.deepEqual(split.header, HEADER)
  assert.equal(split.hunks.length, 2)
  assert.equal(split.hunks[0]?.index, 0)
  assert.equal(split.hunks[0]?.adds, 1)
  assert.equal(split.hunks[0]?.dels, 1)
  assert.equal(split.hunks[1]?.adds, 2)
  assert.equal(split.hunks[1]?.dels, 1)
  assert.deepEqual(split.hunks[1]?.lines, HUNK_2.slice(1))
})

test("buildHunkPatch extracts a single hunk from a multi-hunk diff, header preserved", () => {
  const patch = buildHunkPatch(TWO_HUNK_DIFF, [1])
  assert.equal(patch, [...HEADER, ...HUNK_2].join("\n") + "\n")
  assert.ok(!patch.includes("bravo"))
  // Whole hunk copied verbatim: the @@ counts are NOT rewritten.
  assert.ok(patch.includes("@@ -8,3 +8,4 @@"))
})

test("buildHunkPatch extracts the first hunk and can combine hunks in file order", () => {
  assert.equal(buildHunkPatch(TWO_HUNK_DIFF, [0]), [...HEADER, ...HUNK_1].join("\n") + "\n")
  // Order and duplicates in the selection do not matter; file order wins.
  assert.equal(buildHunkPatch(TWO_HUNK_DIFF, [1, 0, 1]), TWO_HUNK_DIFF)
})

test("buildHunkPatch keeps the no-newline marker attached to its line", () => {
  const diff = [
    ...HEADER,
    "@@ -1,2 +1,2 @@",
    " alpha",
    "-omega",
    "\\ No newline at end of file",
    "+omega-new",
    "\\ No newline at end of file",
  ].join("\n") + "\n"
  const patch = buildHunkPatch(diff, [0])
  assert.equal(patch, diff)
  const lines = patch.split("\n")
  const marker = lines.indexOf("\\ No newline at end of file")
  assert.equal(lines[marker - 1], "-omega")
})

test("buildHunkPatch rejects empty selections, bad indexes, and hunk-less diffs", () => {
  assert.throws(() => buildHunkPatch(TWO_HUNK_DIFF, []), /No hunks selected/)
  assert.throws(() => buildHunkPatch(TWO_HUNK_DIFF, [2]), /out of range/)
  assert.throws(() => buildHunkPatch(TWO_HUNK_DIFF, [-1]), /out of range/)
  assert.throws(() => buildHunkPatch(TWO_HUNK_DIFF, [0.5]), /out of range/)
  assert.throws(() => buildHunkPatch("--- /dev/null\n+++ b/new.txt\n+all new\n", [0]), /no hunks/)
  assert.throws(() => buildHunkPatch("", [0]), /no hunks/)
})
