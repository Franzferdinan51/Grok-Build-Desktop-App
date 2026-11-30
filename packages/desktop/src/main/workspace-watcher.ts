/**
 * workspace-watcher.ts — Phase 3 item 5: live workspace invalidation.
 * One recursive fs.watch on the open workspace (the previous watch is
 * closed when the root changes). Raw fs events are coalesced through a
 * 250 ms debounce so a save burst or a git operation emits a single
 * `workspace:changed`. fs.watch recursive is supported on macOS and on
 * Linux/Windows with modern Node; if it throws, watching silently
 * disables itself and panels keep their manual refresh buttons.
 */
import { watch, type FSWatcher } from "fs"
import { realpathSync } from "fs"

/** Coalesce bursts: fn runs once, `ms` after the last call. Pure/testable. */
export function createDebouncer<A extends unknown[]>(ms: number, fn: (...args: A) => void): (...args: A) => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  return (...args: A) => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => { timer = null; fn(...args) }, ms)
  }
}

export class WorkspaceWatcher {
  private watcher: FSWatcher | null = null
  private root: string | null = null
  private emit: (root: string) => void
  private debounceMs: number

  constructor(emit: (root: string) => void, debounceMs = 250) {
    this.emit = emit
    this.debounceMs = debounceMs
  }

  watch(rootInput: string): boolean {
    let root: string
    try { root = realpathSync(rootInput) } catch { return false }
    if (this.root === root && this.watcher) return true
    this.close()
    const debounced = createDebouncer(this.debounceMs, () => { if (this.root) this.emit(this.root) })
    try {
      this.watcher = watch(root, { recursive: true }, () => debounced())
      this.watcher.on("error", () => this.close())
      this.root = root
      return true
    } catch {
      this.watcher = null
      this.root = null
      return false
    }
  }

  close(): void {
    try { this.watcher?.close() } catch { /* already closed */ }
    this.watcher = null
    this.root = null
  }

  get watching(): string | null { return this.root }
}
