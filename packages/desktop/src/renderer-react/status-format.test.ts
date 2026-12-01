import { test } from "node:test"
import assert from "node:assert/strict"
import { middleTruncate, relativeTime, shortVersion } from "./status-format.ts"

test("shortVersion strips hashes and the redundant product prefix", () => {
  assert.equal(
    shortVersion("grok-local 0.7.0 (f44b5927f13f) grok-build 1.0.45 (559751fdcec0)"),
    "0.7.0 · grok-build 1.0.45",
  )
  assert.equal(shortVersion("0.7.0"), "0.7.0")
  assert.equal(shortVersion(undefined), "")
  assert.equal(shortVersion(""), "")
})

test("relativeTime buckets recent timestamps", () => {
  const now = 1_700_000_000_000
  assert.equal(relativeTime(now - 10_000, now), "just now")
  assert.equal(relativeTime(now - 5 * 60_000, now), "5m ago")
  assert.equal(relativeTime(now - 3 * 3_600_000, now), "3h ago")
  assert.equal(relativeTime(now - 2 * 86_400_000, now), "2d ago")
})

test("middleTruncate keeps short values and elides the middle of long ones", () => {
  assert.equal(middleTruncate("Scratch", 42), "Scratch")
  const out = middleTruncate("/Users/duckets/Library/Application Support/@grok-build/desktop/Scratch", 20)
  assert.equal(out.length, 20)
  assert.ok(out.startsWith("/Users/du"))
  assert.ok(out.endsWith("/Scratch"))
  assert.ok(out.includes("…"))
})
