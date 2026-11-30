import test from "node:test"
import assert from "node:assert/strict"
import { applyMention, filterMentionFiles, findMentionQuery } from "./composer-mentions.ts"

test("findMentionQuery detects a token at start and after whitespace", () => {
  assert.deepEqual(findMentionQuery("@src/ma", 7), { start: 0, query: "src/ma" })
  assert.deepEqual(findMentionQuery("look at @src/ma", 15), { start: 8, query: "src/ma" })
  assert.deepEqual(findMentionQuery("look @", 6), { start: 5, query: "" })
})

test("findMentionQuery ignores emails, finished tokens and plain text", () => {
  assert.equal(findMentionQuery("mail me@example.com", 19), null)
  assert.equal(findMentionQuery("done @file.ts now", 17), null)
  assert.equal(findMentionQuery("plain text", 10), null)
})

test("applyMention replaces the token and lands the caret after it", () => {
  const out = applyMention("look at @src/ma please", 8, 15, "src/main.ts")
  assert.equal(out.text, "look at @src/main.ts  please")
  assert.equal(out.caret, 8 + "@src/main.ts ".length)
})

test("filterMentionFiles matches substrings case-insensitively and caps", () => {
  const files = ["src/Main.ts", "src/util.ts", "README.md", "docs/main.md"]
  assert.deepEqual(filterMentionFiles(files, "main"), ["src/Main.ts", "docs/main.md"])
  assert.deepEqual(filterMentionFiles(files, "", 2), ["src/Main.ts", "src/util.ts"])
  assert.deepEqual(filterMentionFiles(files, "zzz"), [])
})
