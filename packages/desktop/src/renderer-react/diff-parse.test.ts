import { test } from "node:test"
import assert from "node:assert/strict"
import { parseUnifiedDiff } from "./diff-parse.ts"

const SAMPLE = [
  "diff --git a/a.ts b/a.ts",
  "index 111..222 100644",
  "--- a/a.ts",
  "+++ b/a.ts",
  "@@ -1,3 +1,3 @@",
  " keep",
  "-old",
  "+new",
  "+extra",
].join("\n")

test("parseUnifiedDiff classifies lines and counts", () => {
  const parsed = parseUnifiedDiff(SAMPLE)
  assert.equal(parsed.adds, 2)
  assert.equal(parsed.dels, 1)
  assert.equal(parsed.lines.find((l) => l.text.startsWith("@@"))?.kind, "hunk")
  assert.equal(parsed.lines[0]?.kind, "meta")
  assert.equal(parsed.lines.find((l) => l.text === " keep")?.kind, "context")
})

test("parseUnifiedDiff handles empty input", () => {
  const parsed = parseUnifiedDiff("")
  assert.equal(parsed.adds, 0)
  assert.equal(parsed.dels, 0)
  assert.equal(parsed.lines.length, 1)
})
