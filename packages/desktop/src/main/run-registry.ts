/**
 * RunRegistry — the main-process run table for concurrent ACP/headless
 * runs (Phase 2 remainder, item 3). Replaces the backend's singleton
 * active-run fields: each run gets its own execution state keyed by
 * runId, so two runs can proceed simultaneously and be cancelled
 * independently. Pure and dependency-free so it is unit-testable
 * without Electron or child processes.
 */
export class RunRegistry<T> {
  private readonly entries = new Map<string, T>()

  add(runId: string, state: T): T {
    if (this.entries.has(runId)) throw new Error(`Run ${runId} is already registered`)
    this.entries.set(runId, state)
    return state
  }

  get(runId: string): T | undefined {
    return this.entries.get(runId)
  }

  has(runId: string): boolean {
    return this.entries.has(runId)
  }

  remove(runId: string): boolean {
    return this.entries.delete(runId)
  }

  /** Oldest registered run — the legacy "the active run" for single-run callers. */
  first(): T | undefined {
    return this.entries.values().next().value as T | undefined
  }

  all(): T[] {
    return [...this.entries.values()]
  }

  ids(): string[] {
    return [...this.entries.keys()]
  }

  get size(): number {
    return this.entries.size
  }

  clear(): void {
    this.entries.clear()
  }
}
