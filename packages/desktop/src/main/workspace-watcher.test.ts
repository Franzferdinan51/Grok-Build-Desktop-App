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
  writeFileSync(join(dir, "a.txt"), "1")
  writeFileSync(join(dir, "b.txt"), "2")
  // Poll for the first emit instead of a fixed sleep: fs.watch delivery on a
  // loaded CI runner can exceed 200ms (this flaked on GitHub macOS, 2026-11-30).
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
