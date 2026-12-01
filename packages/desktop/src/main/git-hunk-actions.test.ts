import test from "node:test"
import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { promisify } from "node:util"
import { applyGitHunkAction } from "./workspace-tools.ts"

/**
 * Integration test against a REAL temporary git repository (never the
 * app's own checkout): commit a file, change two well-separated regions,
 * stage ONLY hunk 0, then discard ONLY hunk 1, asserting index, working
 * tree, and remaining diff after each step.
 */
const run = promisify(execFile)

const BASE = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join("\n") + "\n"

test("per-hunk stage then discard against a real temp repo", async () => {
  const root = await mkdtemp(`${tmpdir()}/grok-hunks-`)
  try {
    await run("git", ["init", "-q"], { cwd: root })
    await run("git", ["config", "user.email", "test@example.com"], { cwd: root })
    await run("git", ["config", "user.name", "Grok Test"], { cwd: root })
    await writeFile(`${root}/note.txt`, BASE)
    await run("git", ["add", "note.txt"], { cwd: root })
    await run("git", ["commit", "-qm", "initial"], { cwd: root })

    // Two separated regions: line 2 (hunk 0) and line 19 (hunk 1).
    const edited = BASE.replace("line 2", "line 2 CHANGED").replace("line 19", "line 19 CHANGED")
    await writeFile(`${root}/note.txt`, edited)
    const before = await run("git", ["diff", "--", "note.txt"], { cwd: root })
    assert.equal((before.stdout.match(/^@@/gm) || []).length, 2, "expected exactly two hunks")

    // Stage hunk 0 only: index gains region 1, working diff keeps region 2.
    await applyGitHunkAction(root, "note.txt", 0, "stage-hunk")
    const staged = await run("git", ["diff", "--cached", "--", "note.txt"], { cwd: root })
    assert.match(staged.stdout, /line 2 CHANGED/)
    assert.doesNotMatch(staged.stdout, /line 19 CHANGED/)
    const remaining = await run("git", ["diff", "--", "note.txt"], { cwd: root })
    assert.match(remaining.stdout, /line 19 CHANGED/)
    assert.doesNotMatch(remaining.stdout, /line 2 CHANGED/)

    // Discard the remaining hunk (now index 0 of the fresh working diff):
    // the file on disk must end up HEAD + region 1 only.
    await applyGitHunkAction(root, "note.txt", 0, "discard-hunk")
    // Git for Windows may materialize CRLF (core.autocrlf) — normalize
    // like the sibling workspace-tools test does; the assertion is about
    // WHICH regions survived, not the line-ending flavor.
    const onDisk = (await readFile(`${root}/note.txt`, "utf8")).replaceAll("\r\n", "\n")
    assert.equal(onDisk, BASE.replace("line 2", "line 2 CHANGED"))
    const after = await run("git", ["diff", "--", "note.txt"], { cwd: root })
    assert.equal(after.stdout, "")

    // Out-of-range hunk indexes are refused, not silently ignored.
    await writeFile(`${root}/note.txt`, onDisk.replace("line 5", "line 5 CHANGED"))
    await assert.rejects(() => applyGitHunkAction(root, "note.txt", 7, "stage-hunk"), /out of range/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("per-hunk actions refuse untracked files", async () => {
  const root = await mkdtemp(`${tmpdir()}/grok-hunks-untracked-`)
  try {
    await run("git", ["init", "-q"], { cwd: root })
    await run("git", ["config", "user.email", "test@example.com"], { cwd: root })
    await run("git", ["config", "user.name", "Grok Test"], { cwd: root })
    await writeFile(`${root}/seed.txt`, "seed\n")
    await run("git", ["add", "seed.txt"], { cwd: root })
    await run("git", ["commit", "-qm", "initial"], { cwd: root })
    await writeFile(`${root}/fresh.txt`, "brand new\n")
    await assert.rejects(() => applyGitHunkAction(root, "fresh.txt", 0, "stage-hunk"), /Untracked files have no hunks/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
