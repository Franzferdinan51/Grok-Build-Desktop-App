import assert from "node:assert/strict"
import { test } from "node:test"
import { mkdtempSync, mkdirSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"
import { dedupeHooks, grokMemorySummary, listAgentflowPlans, listBundled, parseInspectHooks, parseMcpList, parsePluginList, readAgentflowPlanBody } from "./parity-panels.ts"

test("parseMcpList reads name, target and scope", () => {
  const rows = parseMcpList("  browseros: http://127.0.0.1:9003/mcp (project)\n  rea: /opt/bin/rea mcp\nnoise line\n")
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[0], { name: "browseros", target: "http://127.0.0.1:9003/mcp", scope: "project" })
  assert.equal(rows[1]!.name, "rea")
  assert.equal(rows[1]!.scope, undefined)
})

test("parsePluginList reads id, name and source", () => {
  const rows = parsePluginList("  exec-reviewer-f557f949: exec-reviewer [local: /tmp/plugins/exec-reviewer]\n")
  assert.deepEqual(rows, [{ id: "exec-reviewer-f557f949", name: "exec-reviewer", source: "local: /tmp/plugins/exec-reviewer" }])
})

test("parseInspectHooks + dedupe", () => {
  const json = JSON.stringify({ hooks: [
    { event: "session_start", hookType: "command", target: "/x.sh", compatibilityStatus: "enabled" },
    { event: "session_start", hookType: "command", target: "/x.sh", compatibilityStatus: "enabled" },
    { event: "stop", hookType: "command", target: "/x.sh", compatibilityStatus: "enabled" },
  ] })
  const hooks = parseInspectHooks(json)
  assert.equal(hooks.length, 3)
  assert.equal(dedupeHooks(hooks).length, 2)
  assert.deepEqual(parseInspectHooks("not json"), [])
})

test("listAgentflowPlans reads titles from PLAN.md headings", () => {
  const home = mkdtempSync(join(tmpdir(), "parity-"))
  const dir = join(home, "agentflow", "plans", "abc-123")
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, "PLAN.md"), "# Ship the thing\n\nsteps…\n")
  const plans = listAgentflowPlans(home)
  assert.equal(plans.length, 1)
  assert.equal(plans[0]!.title, "Ship the thing")
  assert.equal(plans[0]!.id, "abc-123")
})

test("listBundled + grokMemorySummary stay metadata-only", () => {
  const home = mkdtempSync(join(tmpdir(), "parity-"))
  mkdirSync(join(home, "bundled", "agents"), { recursive: true })
  writeFileSync(join(home, "bundled", "agents", "explore.md"), "x")
  mkdirSync(join(home, "memory"), { recursive: true })
  writeFileSync(join(home, "memory", "MEMORY.md"), "# Global Memory\n\n## Preferences\n\nsecret body text\n")
  const bundled = listBundled(home)
  assert.deepEqual(bundled, [{ name: "explore", kind: "agent" }])
  const summary = grokMemorySummary(home)
  assert.equal(summary.files.length, 1)
  assert.deepEqual(summary.headings, ["Global Memory", "Preferences"])
  assert.equal(JSON.stringify(summary).includes("secret body"), false)
})

test("readAgentflowPlanBody reads a plan body and rejects traversal", () => {
  const home = mkdtempSync(join(tmpdir(), "parity-"))
  const dir = join(home, "agentflow", "plans", "abc-123")
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, "PLAN.md"), "# Ship the thing\n\nsteps…\n")
  assert.equal(readAgentflowPlanBody("abc-123", home), "# Ship the thing\n\nsteps…\n")
  assert.equal(readAgentflowPlanBody("../abc-123", home), null)
  assert.equal(readAgentflowPlanBody("a/b", home), null)
  assert.equal(readAgentflowPlanBody("missing", home), null)
})
