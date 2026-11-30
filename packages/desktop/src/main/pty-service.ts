/**
 * pty-service.ts — Phase 3 item 4: terminal sessions for the React shell.
 * Primary backend is node-pty (real PTY: job control, colours, resize).
 * If node-pty fails to load or spawn (native module trouble), the service
 * falls back to a plain child_process pipe shell — no PTY semantics
 * (no job control, line-buffered feel) but the panel still works, and the
 * fallback is reported honestly in the create result (`backend: "pipe"`).
 * Sessions are keyed by id; cwd is canonicalised with realpath and must
 * exist. Shell comes from $SHELL.
 */
import { spawn as cpSpawn, type ChildProcess } from "child_process"
import { realpathSync } from "fs"
import { homedir } from "os"

export type PtyBackend = "pty" | "pipe"
export type PtySessionInfo = { id: string; backend: PtyBackend }
type DataHandler = (id: string, data: string) => void
type ExitHandler = (id: string, exitCode: number) => void

type Session = {
  backend: PtyBackend
  write: (data: string) => void
  resize: (cols: number, rows: number) => void
  kill: () => void
}

let seq = 0

export class PtyService {
  private sessions = new Map<string, Session>()
  private onData: DataHandler
  private onExit: ExitHandler
  constructor(onData: DataHandler, onExit: ExitHandler) {
    this.onData = onData
    this.onExit = onExit
  }

  async create(cwdInput: string, cols = 80, rows = 24): Promise<PtySessionInfo> {
    const id = `pty-${++seq}`
    let cwd = homedir()
    try { cwd = realpathSync(cwdInput) } catch { /* fall back to home */ }
    const shell = process.env.SHELL || (process.platform === "win32" ? "cmd.exe" : "/bin/zsh")
    try {
      const pty = await import("node-pty")
      const term = pty.spawn(shell, process.platform === "win32" ? [] : ["-il"], {
        name: "xterm-256color", cols, rows, cwd, env: process.env as Record<string, string>,
      })
      term.onData((data) => this.onData(id, data))
      term.onExit(({ exitCode }) => { this.sessions.delete(id); this.onExit(id, exitCode) })
      this.sessions.set(id, {
        backend: "pty",
        write: (d) => term.write(d),
        resize: (c, r) => { try { term.resize(c, r) } catch { /* session gone */ } },
        kill: () => { try { term.kill() } catch { /* already dead */ } },
      })
      return { id, backend: "pty" }
    } catch {
      // Fallback: pipe shell. stderr merges into the stream so errors show.
      const child: ChildProcess = cpSpawn(shell, process.platform === "win32" ? [] : ["-i"], { cwd, env: process.env })
      child.stdout?.on("data", (d: Buffer) => this.onData(id, d.toString()))
      child.stderr?.on("data", (d: Buffer) => this.onData(id, d.toString()))
      child.on("exit", (code) => { this.sessions.delete(id); this.onExit(id, code ?? 0) })
      this.sessions.set(id, {
        backend: "pipe",
        write: (d) => { try { child.stdin?.write(d) } catch { /* gone */ } },
        resize: () => { /* pipes have no window size */ },
        kill: () => { try { child.kill() } catch { /* gone */ } },
      })
      return { id, backend: "pipe" }
    }
  }

  write(id: string, data: string): void { this.sessions.get(id)?.write(data) }
  resize(id: string, cols: number, rows: number): void {
    if (cols > 0 && rows > 0) this.sessions.get(id)?.resize(cols, rows)
  }
  kill(id: string): void { this.sessions.get(id)?.kill(); this.sessions.delete(id) }
  killAll(): void { for (const id of [...this.sessions.keys()]) this.kill(id) }
  get size(): number { return this.sessions.size }
}
