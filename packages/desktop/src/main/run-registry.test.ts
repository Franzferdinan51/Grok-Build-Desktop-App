import test from "node:test"
import assert from "node:assert/strict"
import { RunRegistry } from "./run-registry.ts"

type FakeRun = { runId: string; cancelled: boolean }

test("registry holds two runs simultaneously and cancels them independently", () => {
  const registry = new RunRegistry<FakeRun>()
  const a = registry.add("run-a", { runId: "run-a", cancelled: false })
  const b = registry.add("run-b", { runId: "run-b", cancelled: false })
  assert.equal(registry.size, 2)
  assert.deepEqual(registry.ids(), ["run-a", "run-b"])
  // Per-run cancel: flag only the targeted run's state.
  const target = registry.get("run-a")
  assert.ok(target)
  target.cancelled = true
  assert.equal(a.cancelled, true)
  assert.equal(b.cancelled, false)
  // Removing one leaves the other fully intact.
  assert.equal(registry.remove("run-a"), true)
  assert.equal(registry.size, 1)
  assert.equal(registry.get("run-b"), b)
  assert.equal(registry.first(), b)
})

test("registry rejects duplicate run ids and reports misses", () => {
  const registry = new RunRegistry<FakeRun>()
  registry.add("run-a", { runId: "run-a", cancelled: false })
  assert.throws(() => registry.add("run-a", { runId: "run-a", cancelled: false }), /already registered/)
  assert.equal(registry.get("nope"), undefined)
  assert.equal(registry.remove("nope"), false)
  assert.equal(registry.has("run-a"), true)
})
