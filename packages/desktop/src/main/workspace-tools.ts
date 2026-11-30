import { execFile, spawn } from "child_process"
import { promisify } from "util"
import { readdir, readFile, realpath, mkdir, stat, writeFile } from "fs/promises"
import { dirname, relative, resolve, sep } from "path"
import { buildHunkPatch } from "../shared/hunk-patch.ts"

const execFileAsync = promisify(execFile)

// Heavyweight / cache / build directories that never belong in a workspace
// file browser or review tree. Mirrors the Hermes Desktop ALWAYS_EXCLUDED list
// so the file browser stays fast and readable across React Native, Flutter,
// Python, Go, Java, and Elixir projects — not just JS/TS repos.
const ignored = new Set([
  // VCS internals
  ".git", ".hg", ".svn",
  // JS/TS package + build output
  "node_modules", "bower_components", "dist", "build", "out", ".turbo", ".parcel-cache",
  ".next", ".nuxt", ".svelte-kit", ".output",
  // Python virtualenvs and caches
  ".venv", "venv", "env", "__pycache__", ".mypy_cache", ".pytest_cache", ".ruff_cache", ".tox",
  // JVM / mobile / native
  ".gradle", "target", "vendor", "Pods",
  // Editor / IDE state
  ".idea",
  // Infra / deploy cache
  ".terraform", ".expo", ".angular", "coverage",
  // OS noise
  ".DS_Store", "Thumbs.db",
])

async function safePath(root: string, candidate: string): Promise<string> {
  const canonicalRoot = await realpath(root)
  const target = resolve(canonicalRoot, candidate)
  if (target !== canonicalRoot && !target.startsWith(canonicalRoot + sep)) throw new Error("Path escapes the workspace")
  const canonicalTarget = await realpath(target)
  if (canonicalTarget !== canonicalRoot && !canonicalTarget.startsWith(canonicalRoot + sep)) throw new Error("Path escapes the workspace through a symbolic link")
  return canonicalTarget
}

async function safeWritePath(root: string, candidate: string): Promise<string> {
  const canonicalRoot = await realpath(root)
  const target = resolve(canonicalRoot, candidate)
  if (target !== canonicalRoot && !target.startsWith(canonicalRoot + sep)) throw new Error("Path escapes the workspace")
  try { return await safePath(canonicalRoot, candidate) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
    // Walk up the parent chain until we find an existing directory, then
    // confirm that ancestor is inside the workspace. Without this, the file
    // editor and any future "new file" workflow cannot create files in a
    // subdirectory that does not yet exist. The walk's canonical-prefix check
    // already guarantees every visited ancestor lives inside the workspace;
    // a `break` therefore means the write is safe — even when the ancestor
    // is an intermediate directory like `src` (writing `src/components/Button.tsx`
    // into an existing `src`) rather than the workspace root itself.
    let parent = dirname(target)
    while (parent !== canonicalRoot && parent !== dirname(parent)) {
      try {
        const canonicalParent = await realpath(parent)
        if (canonicalParent !== canonicalRoot && !canonicalParent.startsWith(canonicalRoot + sep)) throw new Error("Path escapes the workspace through a symbolic link")
        break
      } catch (walkError) {
        if ((walkError as NodeJS.ErrnoException).code !== "ENOENT") throw walkError
        parent = dirname(parent)
      }
    }
    if (parent === dirname(parent)) throw new Error("Path escapes the workspace")
    // Create any missing parent directories between the validated ancestor
    // and the target so the editor can save into brand-new folders.
    await mkdir(dirname(target), { recursive: true })
    return target
  }
}

export type WorkspaceFile = { path: string; size: number }
export async function listWorkspaceFiles(root: string, limit = 1500): Promise<WorkspaceFile[]> {
  const canonicalRoot = await realpath(root); const output: WorkspaceFile[] = []
  async function walk(directory: string, depth: number): Promise<void> {
    if (output.length >= limit) return
    let entries
    try { entries = await readdir(directory, { withFileTypes: true }) }
    catch { return } // unreadable / permission denied — skip silently like Hermes does
    for (const entry of entries) {
      if (ignored.has(entry.name) || entry.name.startsWith(".DS_")) continue
      const path = resolve(directory, entry.name)
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        // Bound recursion so a deeply nested vendored tree that slipped past
        // the ignore list can't make the first browse of a project slow.
        if (depth < 12) await walk(path, depth + 1)
      }
      else if (entry.isFile()) {
        let info
        try { info = await stat(path) } catch { continue }
        if (info.size <= 2_000_000) output.push({ path: relative(canonicalRoot, path), size: info.size })
      }
      if (output.length >= limit) return
    }
  }
  await walk(canonicalRoot, 0); return output.sort((a, b) => a.path.localeCompare(b.path))
}
export type WorkspaceTreeEntry = { path: string; name: string; type: "file" | "dir"; size?: number }
/** Recursive workspace listing including directories (Phase 3 file tree).
 * Same confinement/ignore/symlink rules as listWorkspaceFiles: ignored dirs
 * are pruned, symlinks are never followed, depth capped at 12, entries
 * capped so a huge tree cannot stall the renderer. */
export async function listWorkspaceTree(root: string, limit = 4000): Promise<WorkspaceTreeEntry[]> {
  // A stale project entry can point at a folder that no longer exists;
  // that is an empty tree, not an IPC error (found in GUI verification 2026-11-30).
  let canonicalRoot: string
  try { canonicalRoot = await realpath(root) } catch { return [] }
  const output: WorkspaceTreeEntry[] = []
  async function walk(directory: string, depth: number): Promise<void> {
    if (output.length >= limit) return
    let entries
    try { entries = await readdir(directory, { withFileTypes: true }) } catch { return }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (output.length >= limit) return
      if (ignored.has(entry.name) || entry.name.startsWith(".DS_")) continue
      if (entry.isSymbolicLink()) continue
      const path = resolve(directory, entry.name)
      const rel = relative(canonicalRoot, path)
      if (entry.isDirectory()) {
        output.push({ path: rel, name: entry.name, type: "dir" })
        if (depth < 12) await walk(path, depth + 1)
      } else if (entry.isFile()) {
        let info
        try { info = await stat(path) } catch { continue }
        output.push({ path: rel, name: entry.name, type: "file", size: info.size })
      }
    }
  }
  await walk(canonicalRoot, 0); return output
}
export async function readWorkspaceFile(root: string, path: string): Promise<string> { return readFile(await safePath(root, path), "utf8") }
export async function writeWorkspaceFile(root: string, path: string, content: string): Promise<void> { await writeFile(await safeWritePath(root, path), content, "utf8") }
// Strip ANSI color/escape sequences from command output so the terminal pane
// shows clean text instead of raw `\x1b[32m…` artifacts from tools like
// `ls --color`, `pytest`, or `cargo`. Mirrors the cleanup Hermes performs
// before displaying captured subprocess output.
const ANSI_ESCAPE = /\x1b(?:\[[0-9;?]*[ -/]*[@-~]|[@-Z\\-_]|\][^\x07\x1b]*(?:\x07|\x1b\\))/g
function stripAnsi(value: string): string { return value ? value.replace(ANSI_ESCAPE, "") : value }

export async function runWorkspaceCommand(root: string, command: string): Promise<{ stdout: string; stderr: string; code: number }> {
  if (!command.trim()) throw new Error("Command is required")
  const cwd = await realpath(root); const shell = process.env.SHELL || (process.platform === "win32" ? "cmd.exe" : "/bin/sh")
  const args = process.platform === "win32" ? ["/d", "/s", "/c", command] : ["-lc", command]
  try {
    const { stdout, stderr } = await execFileAsync(shell, args, { cwd, timeout: 120_000, maxBuffer: 5_000_000 })
    return { stdout: stripAnsi(stdout), stderr: stripAnsi(stderr), code: 0 }
  }
  catch (error) {
    const failure = error as { stdout?: string; stderr?: string; code?: number }
    return { stdout: stripAnsi(failure.stdout || ""), stderr: stripAnsi(failure.stderr || String(error)), code: typeof failure.code === "number" ? failure.code : 1 }
  }
}

export async function gitChangedFiles(root: string): Promise<{ status: string; path: string; staged?: boolean }[]> {
  const cwd = await realpath(root)
  let stdout: string
  try { ({ stdout } = await execFileAsync("git", ["status", "--porcelain=v1", "-z", "--untracked-files=normal"], { cwd, timeout: 10_000 })) }
  catch { return [] }
  const records = stdout.split("\0").filter(Boolean)
  const changes: { status: string; path: string; staged?: boolean }[] = []
  for (let index = 0; index < records.length; index++) {
    const record = records[index]!
    const status = record.slice(0, 2).trim() || "M"
    changes.push({ status, staged: record[0] !== " ", path: record.slice(3) })
    if (/^[RC]/.test(status) || /[RC]$/.test(status)) index++
  }
  return changes
}
export async function gitFileDiff(root: string, path: string): Promise<string> {
  const cwd = await realpath(root); await safePath(cwd, path)
  const status = (await gitChangedFiles(cwd)).find((entry) => entry.path === path)?.status
  if (status === "??") return `--- /dev/null\n+++ b/${path}\n` + (await readWorkspaceFile(cwd, path)).split("\n").map((line) => `+${line}`).join("\n")
  const { stdout } = await execFileAsync("git", ["diff", "--", path], { cwd, timeout: 10_000, maxBuffer: 5_000_000 })
  if (stdout) return stdout
  const staged = await execFileAsync("git", ["diff", "--cached", "--", path], { cwd, timeout: 10_000, maxBuffer: 5_000_000 })
  return staged.stdout || "No diff for this file."
}

export type GitFileAction = "stage" | "unstage" | "discard"

export type GitWorktree = { path: string; branch?: string; head?: string; detached: boolean; isMain: boolean }
export type GitBranch = { name: string; remote: boolean }
export type CreateGitWorktreeInput = { name: string; branch: string; mode?: "new" | "existing"; baseRef?: string }

export function parseGitWorktrees(output: string): GitWorktree[] {
  return output.split(/\n\s*\n/).map((block) => {
    const path = block.match(/^worktree (.+)$/m)?.[1]?.trim() || ""
    const head = block.match(/^HEAD ([0-9a-f]+)$/m)?.[1]
    const branch = block.match(/^branch refs\/heads\/(.+)$/m)?.[1]?.trim()
    return { path, branch, head, detached: !branch, isMain: false }
  }).filter((entry) => entry.path).map((entry, index, entries) => ({ ...entry, isMain: index === 0 || entry.path === entries[0]?.path }))
}

export async function gitWorktrees(root: string): Promise<GitWorktree[]> {
  const cwd = await realpath(root)
  try {
    const { stdout } = await execFileAsync("git", ["worktree", "list", "--porcelain"], { cwd, timeout: 10_000 })
    return parseGitWorktrees(stdout)
  } catch {
    return []
  }
}

const worktreeNamePattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const branchPattern = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/

function validateGitRef(value: string, label: string): string {
  const ref = value.trim()
  if (!ref || ref.length > 200 || ref.startsWith("-") || ref.includes("..") || /[\u0000-\u001f\u007f\s]/.test(ref) || !branchPattern.test(ref)) throw new Error(`${label} is not a valid Git ref`)
  return ref
}

export async function gitBranches(root: string): Promise<GitBranch[]> {
  const cwd = await realpath(root)
  try {
    const { stdout } = await execFileAsync("git", ["for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes"], { cwd, timeout: 10_000 })
    return stdout.split(/\r?\n/).map((ref) => ref.trim()).filter((ref) => ref && !ref.endsWith("/HEAD")).map((ref) => ref.startsWith("refs/remotes/")
      ? { name: ref.slice("refs/remotes/".length), remote: true }
      : { name: ref.slice("refs/heads/".length), remote: false })
  } catch {
    return []
  }
}

/** Create one explicitly named worktree under the repo's hidden .worktrees folder. */
export async function createGitWorktree(root: string, input: CreateGitWorktreeInput): Promise<GitWorktree> {
  const cwd = await realpath(root)
  const { stdout: repoRootOutput } = await execFileAsync("git", ["rev-parse", "--show-toplevel"], { cwd, timeout: 10_000 })
  const repoRoot = await realpath(repoRootOutput.trim())
  const name = input.name.trim()
  if (!worktreeNamePattern.test(name)) throw new Error("Worktree name must be a short folder name without slashes")
  const branch = validateGitRef(input.branch, "Branch")
  const mode = input.mode || "new"
  const parent = resolve(repoRoot, ".worktrees")
  const destination = resolve(parent, name)
  if (destination !== parent && !destination.startsWith(parent + sep)) throw new Error("Worktree destination escapes the repository")
  try {
    await stat(destination)
    throw new Error("A worktree already exists at that name")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
  }
  await mkdir(parent, { recursive: true })
  const canonicalParent = await realpath(parent)
  if (canonicalParent !== repoRoot && !canonicalParent.startsWith(repoRoot + sep)) throw new Error("The .worktrees folder escapes the repository")
  const args = mode === "existing"
    ? ["worktree", "add", destination, branch]
    : ["worktree", "add", "-b", branch, destination, validateGitRef(input.baseRef || "HEAD", "Base ref")]
  try {
    await execFileAsync("git", args, { cwd: repoRoot, timeout: 30_000, maxBuffer: 2_000_000 })
  } catch (error) {
    const detail = (error as { stderr?: string }).stderr?.trim()
    throw new Error(detail || "Git could not create the worktree")
  }
  const created = (await gitWorktrees(repoRoot)).find((worktree) => resolve(worktree.path) === destination)
  if (!created) throw new Error("Git created the worktree but it could not be re-read")
  return created
}

export async function applyGitFileAction(root: string, path: string, action: GitFileAction): Promise<void> {
  const cwd = await realpath(root)
  await safePath(cwd, path)
  const change = (await gitChangedFiles(cwd)).find((entry) => entry.path === path)
  if (!change) throw new Error("File is no longer changed")
  if (action === "stage") {
    await execFileAsync("git", ["add", "--", path], { cwd, timeout: 10_000 })
    return
  }
  if (action === "unstage") {
    await execFileAsync("git", ["restore", "--staged", "--", path], { cwd, timeout: 10_000 })
    return
  }
  if (change.status === "??") throw new Error("Untracked files cannot be discarded from the review panel")
  await execFileAsync("git", ["restore", "--staged", "--worktree", "--", path], { cwd, timeout: 10_000 })
}

export type GitHunkAction = "stage-hunk" | "discard-hunk"

/** Feed a patch to `git apply` on stdin. argv-only spawn: neither the
 * patch nor any path is ever interpolated into a shell string. */
function gitApplyPatch(cwd: string, args: string[], patch: string): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("git", args, { cwd })
    let stderr = ""
    child.stderr.on("data", (chunk) => { stderr += String(chunk) })
    child.on("error", reject)
    child.on("close", (code) => {
      if (code === 0) resolvePromise()
      else reject(new Error(stderr.trim() || `git apply failed with exit code ${code}`))
    })
    child.stdin.on("error", () => { /* surfaced via close/error above */ })
    child.stdin.end(patch)
  })
}

/**
 * Per-hunk accept/reject for ONE hunk of a tracked file's working-tree
 * diff. The patch is rebuilt here from a FRESH `git diff` (preimage =
 * the index, which is exactly what `git apply --cached` and a reverse
 * apply to the working tree both expect) — the renderer only names the
 * file, the hunk index, and the action. One hunk per call; the panel
 * refreshes (and re-reads the diff) between calls, so hunk indexes are
 * always interpreted against current state and no offset bookkeeping
 * is needed. Unstage-hunk is deliberately not offered: the panel's diff
 * is the working-tree diff, whose hunks do not describe staged content.
 */
export async function applyGitHunkAction(root: string, path: string, hunkIndex: number, action: GitHunkAction): Promise<void> {
  const cwd = await realpath(root)
  await safePath(cwd, path)
  const change = (await gitChangedFiles(cwd)).find((entry) => entry.path === path)
  if (!change) throw new Error("File is no longer changed")
  if (change.status === "??") throw new Error("Untracked files have no hunks — stage or discard the whole file instead")
  const { stdout: diff } = await execFileAsync("git", ["diff", "--", path], { cwd, timeout: 10_000, maxBuffer: 5_000_000 })
  if (!diff.trim()) throw new Error("No unstaged hunks for this file — its changes may already be staged")
  const patch = buildHunkPatch(diff, [hunkIndex])
  if (action === "stage-hunk") {
    await gitApplyPatch(cwd, ["apply", "--cached"], patch)
    return
  }
  await gitApplyPatch(cwd, ["apply", "--reverse"], patch)
}
