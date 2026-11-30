/**
 * TerminalPanel.tsx — Phase 3 item 4: xterm.js terminal.
 * Backed by the main-process PtyService over `pty:*` IPC (node-pty when
 * the native module loads — verified under Electron on this Mac — with
 * an honest pipe-shell fallback whose backend name is shown in the
 * header). v1 is a single session; multiple terminal tabs are listed
 * as remaining in MODERNIZATION.md. cwd = the open workspace, shell
 * from $SHELL (main side).
 */
import { useEffect, useRef, useState } from "react"
import { Text } from "@astryxdesign/core/Text"
import { Heading } from "@astryxdesign/core/Heading"
import { Terminal } from "@xterm/xterm"
import { FitAddon } from "@xterm/addon-fit"
import "@xterm/xterm/css/xterm.css"
import { useWorkspaceRoot } from "./WorkspacePanel"

export function TerminalPanel() {
  const root = useWorkspaceRoot()
  const hostRef = useRef<HTMLDivElement>(null)
  const [backend, setBackend] = useState<string>("")

  useEffect(() => {
    if (!root || !hostRef.current) return
    const term = new Terminal({ fontSize: 13, convertEol: false, cursorBlink: true })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(hostRef.current)
    fit.fit()
    let sessionId: string | null = null
    let disposed = false
    const offData = window.api.pty.onData(({ id, data }) => { if (id === sessionId) term.write(data) })
    const offExit = window.api.pty.onExit(({ id, exitCode }) => { if (id === sessionId) term.write(`\r\n[session exited: ${exitCode}]\r\n`) })
    window.api.pty.create(root, term.cols, term.rows).then(({ id, backend: b }) => {
      if (disposed) { void window.api.pty.kill(id); return }
      sessionId = id
      setBackend(b)
      term.focus()
    }).catch((e) => term.write(`Failed to start shell: ${e instanceof Error ? e.message : String(e)}\r\n`))
    const input = term.onData((data) => { if (sessionId) void window.api.pty.write(sessionId, data) })
    const observer = new ResizeObserver(() => {
      fit.fit()
      if (sessionId) void window.api.pty.resize(sessionId, term.cols, term.rows)
    })
    observer.observe(hostRef.current)
    return () => {
      disposed = true
      observer.disconnect()
      input.dispose()
      offData()
      offExit()
      if (sessionId) void window.api.pty.kill(sessionId)
      term.dispose()
    }
  }, [root])

  return (
    <div className="terminal-host">
      <div className="ide-tree-head">
        <Heading level={3}>Terminal</Heading>
        <Text type="supporting">{backend ? (backend === "pty" ? "node-pty session" : "pipe-shell fallback (no PTY)") : "starting…"} · {root || "no workspace"}</Text>
      </div>
      <div className="terminal-xterm" ref={hostRef} />
    </div>
  )
}
