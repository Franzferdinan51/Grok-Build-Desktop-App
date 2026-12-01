import { test } from "node:test"
import assert from "node:assert/strict"
import {
  groupTranscript, groupClosedTitle, groupRunningTitle, toolCategoryOf,
  toolIsLive, formatTurnDuration, type GroupLog, type ProcessGroup,
} from "./transcript-groups.ts"

const tool = (update: Record<string, unknown>, repeat?: number): GroupLog => ({
  kind: "tool",
  content: JSON.stringify(update),
  ...(repeat ? { repeat } : {}),
})
const text = (content: string): GroupLog => ({ kind: "text", content })
const thought = (content: string): GroupLog => ({ kind: "thought", content })

const groupsOf = (logs: GroupLog[], live = false) =>
  groupTranscript(logs, live).filter((s): s is ProcessGroup => s.type === "group")

test("replies break groups; plan and error stand alone", () => {
  const segs = groupTranscript([
    tool({ kind: "read", title: "Read", status: "completed" }),
    text("intermediate reply"),
    tool({ kind: "execute", title: "Run", status: "completed" }),
    { kind: "plan", content: "[]" },
    { kind: "error", content: "boom" },
    tool({ kind: "read", title: "Read", status: "completed" }),
  ], false)
  assert.deepEqual(segs.map((s) => s.type), ["group", "reply", "group", "standalone", "standalone", "group"])
})

test("thought and phase join the surrounding group", () => {
  const segs = groupTranscript([
    thought("hmm"),
    { kind: "phase", content: "working" },
    tool({ kind: "read", title: "Read", status: "completed" }),
  ], false)
  assert.equal(segs.length, 1)
  assert.equal((segs[0] as ProcessGroup).logs.length, 3)
})

test("ACP kinds classify into DSH categories", () => {
  assert.equal(toolCategoryOf(tool({ kind: "read", title: "x" }).content), "read")
  assert.equal(toolCategoryOf(tool({ kind: "edit", title: "x" }).content), "edit")
  assert.equal(toolCategoryOf(tool({ kind: "delete", title: "x" }).content), "edit")
  assert.equal(toolCategoryOf(tool({ kind: "move", title: "x" }).content), "edit")
  assert.equal(toolCategoryOf(tool({ kind: "search", title: "x" }).content), "search")
  assert.equal(toolCategoryOf(tool({ kind: "execute", title: "x" }).content), "commands")
  assert.equal(toolCategoryOf(tool({ kind: "fetch", title: "x" }).content), "webFetch")
  assert.equal(toolCategoryOf(tool({ kind: "switch_mode", title: "x" }).content), "plan")
  assert.equal(toolCategoryOf(tool({ kind: "think", title: "x" }).content), null)
})

test("kind-less payloads fall back to the recorded name", () => {
  assert.equal(toolCategoryOf(tool({ title: "web_search" }).content), "webSearch")
  assert.equal(toolCategoryOf(tool({ title: "spawn_subagent" }).content), "subagents")
  assert.equal(toolCategoryOf(tool({ title: "grep" }).content), "search")
  assert.equal(toolCategoryOf(tool({ title: "bash" }).content), "commands")
  assert.equal(toolCategoryOf(tool({ title: "mystery_tool" }).content), "tools")
  assert.equal(toolCategoryOf("not json"), null)
})

test("counts count calls, honour ×N aggregation, rank by count then first occurrence", () => {
  const [g] = groupsOf([
    tool({ kind: "execute", title: "Run", status: "completed" }),
    tool({ kind: "read", title: "Read", status: "completed" }, 3),
    tool({ kind: "execute", title: "Run", status: "completed" }),
  ])
  assert.deepEqual(g.counts, [
    { category: "read", count: 3 },
    { category: "commands", count: 2 },
  ])
})

test("closed titles: one, two, three, and more-than-three categories", () => {
  const one = groupsOf([tool({ kind: "read", title: "R", status: "completed" })])[0]
  assert.equal(groupClosedTitle(one), "Read files")
  const two = groupsOf([
    tool({ kind: "read", title: "R", status: "completed" }),
    tool({ kind: "execute", title: "X", status: "completed" }),
  ])[0]
  assert.equal(groupClosedTitle(two), "Read files and ran commands")
  const four = groupsOf([
    tool({ kind: "read", title: "R", status: "completed" }),
    tool({ kind: "execute", title: "X", status: "completed" }),
    tool({ kind: "edit", title: "E", status: "completed" }),
    tool({ kind: "search", title: "S", status: "completed" }),
  ])[0]
  assert.equal(groupClosedTitle(four), "Read files, ran commands, edited files etc.")
})

test("reasoning-only group is an analysis, running or closed", () => {
  const [closedG] = groupsOf([thought("deep thought")])
  assert.equal(groupClosedTitle(closedG), "Analysis completed")
  const [liveG] = groupsOf([thought("deep thought")], true)
  assert.equal(liveG.closed, false)
  assert.equal(groupRunningTitle(liveG), "Analyzing the request")
})

test("running title names the live call and its detail", () => {
  const [g] = groupsOf([
    tool({ kind: "read", title: "Read", status: "completed", locations: [{ path: "src/a.ts" }] }),
    tool({ kind: "execute", title: "Run tests", status: "in_progress", rawInput: { command: "pnpm test" } }),
  ], true)
  assert.equal(g.liveCategory, "commands")
  assert.equal(groupRunningTitle(g), "Running commands · pnpm test")
})

test("running title with nothing live falls back to work-so-far + next-step phrase", () => {
  const [g] = groupsOf([
    tool({ kind: "read", title: "Read", status: "completed" }),
  ], true)
  assert.equal(groupRunningTitle(g), "Read files, thinking about the next step")
})

test("only the last group of a live message is open; failed groups are marked", () => {
  const segs = groupTranscript([
    tool({ kind: "read", title: "R", status: "completed" }),
    text("reply"),
    tool({ kind: "execute", title: "X", status: "failed" }),
  ], true)
  const gs = segs.filter((s): s is ProcessGroup => s.type === "group")
  assert.equal(gs[0].closed, true)
  assert.equal(gs[1].closed, false)
  assert.equal(gs[1].failed, true)
})

test("toolIsLive treats pending/in_progress as live and settled states as done", () => {
  assert.equal(toolIsLive(tool({ title: "x", status: "in_progress" }).content), true)
  assert.equal(toolIsLive(tool({ title: "x", status: "pending" }).content), true)
  assert.equal(toolIsLive(tool({ title: "x", status: "completed" }).content), false)
  assert.equal(toolIsLive(tool({ title: "x", status: "failed" }).content), false)
})

test("formatTurnDuration uses whole seconds, then minutes, then hours", () => {
  assert.equal(formatTurnDuration(0), "0s")
  assert.equal(formatTurnDuration(42_400), "42s")
  assert.equal(formatTurnDuration(83_000), "1m 23s")
  assert.equal(formatTurnDuration(3_723_000), "1h 2m")
})
