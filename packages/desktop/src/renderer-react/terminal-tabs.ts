/**
 * terminal-tabs.ts — pure session-list logic for the React terminal's
 * multi-tab model (Phase 9 parity item 6). No DOM, no IPC — unit-tested.
 *
 * A session is one shell spawned through `pty:create`; its `id` is the
 * pty id returned by the main process. Tabs are numbered from a
 * monotonically increasing counter so a closed tab's number is never
 * reused while the panel lives (Terminal 1, 2, 3 … even after closes).
 *
 * Close rules: closing a background tab keeps the active tab. Closing
 * the active tab activates its right neighbour (the tab that slides
 * into its place); when there is no right neighbour it falls back to
 * the left neighbour; closing the last tab leaves the empty state
 * (`activeId: null`, no sessions).
 */

export type TerminalSession = {
  /** Pty id from `pty:create` — also the key pty data/exit events carry. */
  id: string
  /** Auto-numbered label base, e.g. "Terminal 2". */
  title: string
  cwd: string
  /** Backend reported by the main process: "pty" | "pipe" | "" while unknown. */
  backend: string
  /** null while the shell is running; the exit code once it has exited. */
  exitCode: number | null
}

export type TerminalTabsState = {
  sessions: TerminalSession[]
  activeId: string | null
  /** Next tab number to hand out; only ever increases. */
  nextNumber: number
}

export const emptyTerminalTabs: TerminalTabsState = { sessions: [], activeId: null, nextNumber: 1 }

/** Append a new session for an already-created pty and make it active. */
export function addTerminalSession(
  state: TerminalTabsState,
  input: { id: string; cwd: string; backend?: string },
): TerminalTabsState {
  if (state.sessions.some((s) => s.id === input.id)) return state
  const session: TerminalSession = {
    id: input.id,
    title: `Terminal ${state.nextNumber}`,
    cwd: input.cwd,
    backend: input.backend ?? "",
    exitCode: null,
  }
  return {
    sessions: [...state.sessions, session],
    activeId: session.id,
    nextNumber: state.nextNumber + 1,
  }
}

/** Remove a session, applying the neighbour rules for the active tab. */
export function closeTerminalSession(state: TerminalTabsState, id: string): TerminalTabsState {
  const index = state.sessions.findIndex((s) => s.id === id)
  if (index < 0) return state
  const sessions = state.sessions.filter((s) => s.id !== id)
  let activeId = state.activeId
  if (state.activeId === id) {
    // Right neighbour first (it now sits at `index`), then left, then empty.
    activeId = sessions[index]?.id ?? sessions[index - 1]?.id ?? null
  }
  return { ...state, sessions, activeId }
}

/** Make an existing session active; unknown ids are a no-op. */
export function activateTerminalSession(state: TerminalTabsState, id: string): TerminalTabsState {
  if (state.activeId === id || !state.sessions.some((s) => s.id === id)) return state
  return { ...state, activeId: id }
}

/** Record that a session's shell exited. Idempotent; unknown ids are a no-op. */
export function markTerminalExited(state: TerminalTabsState, id: string, exitCode: number): TerminalTabsState {
  const session = state.sessions.find((s) => s.id === id)
  if (!session || session.exitCode !== null) return state
  return {
    ...state,
    sessions: state.sessions.map((s) => (s.id === id ? { ...s, exitCode } : s)),
  }
}

/** The session currently shown, or null in the empty state. */
export function activeTerminalSession(state: TerminalTabsState): TerminalSession | null {
  return state.sessions.find((s) => s.id === state.activeId) ?? null
}

/** Tab label: the title, plus the exit state once the shell has exited. */
export function terminalTabLabel(session: TerminalSession): string {
  return session.exitCode === null ? session.title : `${session.title} · exited (${session.exitCode})`
}
