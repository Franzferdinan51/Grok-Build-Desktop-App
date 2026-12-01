import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { prebuildDirsToPrune, pruneNodePtyPrebuilds } from "./prune-prebuilds.mjs"

const ALL = ["darwin-arm64", "darwin-x64", "win32-arm64", "win32-x64"]

test("keeps only the host platform-arch prebuild", () => {
  assert.deepEqual(prebuildDirsToPrune(ALL, "darwin", "arm64"), ["darwin-x64", "win32-arm64", "win32-x64"])
  assert.deepEqual(prebuildDirsToPrune(ALL, "win32", "x64"), ["darwin-arm64", "darwin-x64", "win32-arm64"])
})

test("nothing to prune when only the host prebuild ships", () => {
  assert.deepEqual(prebuildDirsToPrune(["darwin-arm64"], "darwin", "arm64"), [])
})

test("prunes a copied package on disk, leaving the host prebuild intact", () => {
  const dir = mkdtempSync(join(tmpdir(), "pty-prune-"))
  const prebuilds = join(dir, "prebuilds")
  for (const name of ALL) {
    mkdirSync(join(prebuilds, name), { recursive: true })
    writeFileSync(join(prebuilds, name, "pty.node"), "binary")
  }
  const removed = pruneNodePtyPrebuilds(dir, "darwin", "arm64")
  assert.deepEqual(removed.sort(), ["darwin-x64", "win32-arm64", "win32-x64"])
  assert.deepEqual(readdirSync(prebuilds), ["darwin-arm64"])
})

test("a package without prebuilds is a no-op", () => {
  const dir = mkdtempSync(join(tmpdir(), "pty-prune-empty-"))
  assert.deepEqual(pruneNodePtyPrebuilds(dir, "darwin", "arm64"), [])
})
