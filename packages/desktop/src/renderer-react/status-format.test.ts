import { test } from "node:test"
import assert from "node:assert/strict"
import { cadenceLabel, middleTruncate, relativeTime, runStatusVariant, shortVersion, statusLabel } from "./status-format.ts"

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

test("runStatusVariant maps the shared taxonomy", () => {
  assert.equal(runStatusVariant("failed"), "error")
  assert.equal(runStatusVariant("completed"), "success")
  assert.equal(runStatusVariant("running"), "info")
  assert.equal(runStatusVariant("cancelled"), "warning")
  assert.equal(runStatusVariant("queued"), "neutral")
  assert.equal(runStatusVariant(undefined), "neutral")
})

test("statusLabel prettifies status words", () => {
  assert.equal(statusLabel("in_progress"), "In progress")
  assert.equal(statusLabel("failed"), "Failed")
  assert.equal(statusLabel(""), "Unknown")
})

test("cadenceLabel names schedule repeats in words", () => {
  assert.equal(cadenceLabel(0), "Runs once")
  assert.equal(cadenceLabel(60), "Hourly")
  assert.equal(cadenceLabel(1440), "Daily")
  assert.equal(cadenceLabel(10080), "Weekly")
  assert.equal(cadenceLabel(2880), "Every 2 days")
  assert.equal(cadenceLabel(90), "Every 90 minutes")
})
