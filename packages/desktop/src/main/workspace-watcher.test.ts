import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, realpathSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"
import { createDebouncer, WorkspaceWatcher } from "./workspace-watcher.ts"

test("createDebouncer coalesces a burst into one call with the last args", async () => {
  const seen: string[] = []
  const fire = createDebouncer(20, (v: string) => seen.push(v))
  fire("a"); fire("b"); fire("c")
  await new Promise((r) => setTimeout(r, 60))
  assert.deepEqual(seen, ["c"])
})

test("WorkspaceWatcher emits once for a burst of file writes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "grok-watch-"))
  const roots: string[] = []
  const watcher = new WorkspaceWatcher((root) => roots.push(root), 30)
  assert.equal(watcher.watch(dir), true)
  assert.equal(watcher.watch(dir), true) // same root: no re-watch
  // Warm-up: fs.watch arms asynchronously (FSEvents stream start on macOS),
  // and writes that land before it is live are lost — on loaded GitHub macOS
  // runners that ate the whole burst (0 emits in a 5s poll, twice,
  // 2026-11-30). Probe until the watcher proves it is live, drain to a quiet
  // window so no straggler probe emit can pollute the measurement, and only
  // then measure the burst.
  const armDeadline = Date.now() + 15000
  let probe = 0
  while (roots.length === 0 && Date.now() < armDeadline) {
    writeFileSync(join(dir, `probe-${probe++}.txt`), "x")
    await new Promise((r) => setTimeout(r, 100))
  }
  assert.ok(roots.length > 0, "watcher never emitted for probe writes")
  let lastCount = -1
  while (roots.length !== lastCount) {
    lastCount = roots.length
    await new Promise((r) => setTimeout(r, 200))
  }
  roots.length = 0
  writeFileSync(join(dir, "a.txt"), "1")
  writeFileSync(join(dir, "b.txt"), "2")
  const deadline = Date.now() + 5000
  while (roots.length === 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25))
  await new Promise((r) => setTimeout(r, 150)) // settle window: duplicates would land here
  watcher.close()
  assert.equal(roots.length, 1)
  assert.equal(roots[0], realpathSync(dir))
})

test("WorkspaceWatcher refuses a missing root", () => {
  const watcher = new WorkspaceWatcher(() => {}, 10)
  assert.equal(watcher.watch(join(tmpdir(), "definitely-not-here-xyz")), false)
  assert.equal(watcher.watching, null)
})
