import { test } from "node:test"
import assert from "node:assert/strict"
import {
  cleanSessionTitle,
  firstLinePreview,
  formatUsage,
  parsePlanEntries,
  parseUsage,
  summarizeToolUpdate,
} from "./transcript-events.ts"

test("parsePlanEntries reads a bare entries array", () => {
  const entries = parsePlanEntries(
    JSON.stringify([
      { content: "Read the repo", status: "completed" },
      { content: "Write the fix", status: "in_progress" },
      { content: "Run tests" },
    ]),
  )
  assert.equal(entries?.length, 3)
  assert.equal(entries?.[0].status, "completed")
  assert.equal(entries?.[2].status, "pending")
})

test("parsePlanEntries reads an event object carrying entries", () => {
  const entries = parsePlanEntries(
    JSON.stringify({ type: "plan", entries: [{ title: "Step one", status: "pending" }] }),
  )
  assert.deepEqual(entries, [{ content: "Step one", status: "pending" }])
})

test("parsePlanEntries rejects non-plan content", () => {
  assert.equal(parsePlanEntries("not json"), null)
  assert.equal(parsePlanEntries(JSON.stringify({ hello: "world" })), null)
  assert.equal(parsePlanEntries(JSON.stringify([])), null)
  assert.equal(parsePlanEntries(JSON.stringify([{ status: "pending" }])), null)
})

test("summarizeToolUpdate extracts name, target and status from an ACP tool call", () => {
  const s = summarizeToolUpdate(
    JSON.stringify({
      sessionUpdate: "tool_call",
      title: "Read file",
      kind: "read",
      status: "completed",
      locations: [{ path: "/repo/src/index.ts" }],
    }),
  )
  assert.deepEqual(s, { name: "Read file", target: "/repo/src/index.ts", status: "completed" })
})

test("summarizeToolUpdate falls back to args for the target", () => {
  const s = summarizeToolUpdate(
    JSON.stringify({ name: "bash", args: { command: "pnpm test" }, status: "in_progress" }),
  )
  assert.deepEqual(s, { name: "bash", target: "pnpm test", status: "in_progress" })
})

test("summarizeToolUpdate rejects payloads without a tool identity", () => {
  assert.equal(summarizeToolUpdate("plain text"), null)
  assert.equal(summarizeToolUpdate(JSON.stringify({ status: "completed" })), null)
})

test("parseUsage tolerates snake_case, camelCase and nesting", () => {
  assert.deepEqual(parseUsage(JSON.stringify({ input_tokens: 1200, output_tokens: 340 })), {
    inputTokens: 1200,
    outputTokens: 340,
    totalTokens: undefined,
    durationMs: undefined,
  })
  assert.deepEqual(parseUsage(JSON.stringify({ usage: { promptTokens: 10, completionTokens: 5, durationMs: 2200 } })), {
    inputTokens: 10,
    outputTokens: 5,
    totalTokens: undefined,
    durationMs: 2200,
  })
  assert.equal(parseUsage(JSON.stringify({ size: 200000, used: 4000 })), null)
  assert.equal(parseUsage("nope"), null)
})

test("formatUsage renders compact counts and durations", () => {
  assert.equal(formatUsage({ inputTokens: 1200, outputTokens: 340, durationMs: 3200 }), "1.2k in · 340 out · 3.2s")
  assert.equal(formatUsage({ totalTokens: 42000 }), "42k tokens")
  assert.equal(formatUsage({}), "")
})

test("cleanSessionTitle strips markdown and takes the first line", () => {
  assert.equal(cleanSessionTitle("## Recent conversation context\nmore text"), "Recent conversation context")
  assert.equal(cleanSessionTitle("**Fix** the   thing"), "Fix the thing")
  assert.equal(cleanSessionTitle(""), "Untitled session")
  assert.equal(cleanSessionTitle(undefined), "Untitled session")
  assert.equal(cleanSessionTitle("\n\n  hello world  \nsecond"), "hello world")
})

test("firstLinePreview truncates long first lines", () => {
  assert.equal(firstLinePreview("short"), "short")
  assert.equal(firstLinePreview("\n\nfirst\nsecond"), "first")
  const long = firstLinePreview("x".repeat(100), 10)
  assert.equal(long.length, 10)
  assert.ok(long.endsWith("…"))
})
