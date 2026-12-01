/**
 * TerminalPanel.tsx — Phase 3 item 4 / Phase 9 parity item 6: xterm.js
 * terminal with multiple tabs. Backed by the main-process PtyService
 * over `pty:*` IPC (node-pty when the native module loads — verified
 * under Electron on this Mac — with an honest pipe-shell fallback whose
 * backend name is shown in the header). PtyService already spawns one
 * shell per `pty:create`, so each tab is an independent session; the
 * session-list transitions live in the pure terminal-tabs.ts module.
 *
 * Every tab keeps its own xterm instance mounted (inactive tabs are
 * display:none, never unmounted) so scrollback survives switching.
 * The panel registers the global pty onData/onExit subscriptions once
 * and dispatches by pty id to the owning tab's xterm. cwd = the open
 * workspace, shell from $SHELL (main side).
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { Text } from "@astryxdesign/core/Text"
import { Heading } from "@astryxdesign/core/Heading"
import { Button } from "@astryxdesign/core/Button"
import { Plus, X } from "lucide-react"
import { Terminal } from "@xterm/xterm"
import { FitAddon } from "@xterm/addon-fit"
import "@xterm/xterm/css/xterm.css"
import { useWorkspaceRoot } from "./WorkspacePanel"
import { notify } from "./store"
import {
  activateTerminalSession,
  activeTerminalSession,
  addTerminalSession,
  closeTerminalSession,
  emptyTerminalTabs,
  markTerminalExited,
  terminalTabLabel,
  type TerminalSession,
  type TerminalTabsState,
} from "./terminal-tabs"

type TermHandle = { term: Terminal; fit: FitAddon }

/**
 * One tab's xterm. Mounted for the tab's whole life; visibility is the
 * parent's job (display:none on the wrapper). Registers its handle in
 * the panel registry so the panel's single pty dispatch can find it.
 * Owns no pty lifecycle: the panel creates and kills the shell.
 */
function TerminalView({ session, active, registry }: {
  session: TerminalSession
  active: boolean
  registry: React.MutableRefObject<Map<string, TermHandle>>
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef(active)
  activeRef.current = active

  useEffect(() => {
    if (!hostRef.current) return
    const term = new Terminal({ fontSize: 13, convertEol: false, cursorBlink: true })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(hostRef.current)
    registry.current.set(session.id, { term, fit })
    if (activeRef.current) {
      fit.fit()
      void window.api.pty.resize(session.id, term.cols, term.rows).catch(() => {})
      term.focus()
    }
    const input = term.onData((data) => {
      void window.api.pty.write(session.id, data).catch(() => {})
    })
    const observer = new ResizeObserver(() => {
      if (!activeRef.current) return // hidden tabs have no real size; fitted on activation
      fit.fit()
      void window.api.pty.resize(session.id, term.cols, term.rows).catch(() => {})
    })
    observer.observe(hostRef.current)
    return () => {
      observer.disconnect()
      input.dispose()
      registry.current.delete(session.id)
      term.dispose()
    }
    // One xterm per tab, created on mount and disposed on unmount (tab close).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id])

  // Fit + focus when this tab becomes the visible one.
  useEffect(() => {
    if (!active) return
    const handle = registry.current.get(session.id)
    if (!handle) return
    const raf = requestAnimationFrame(() => {
      handle.fit.fit()
      void window.api.pty.resize(session.id, handle.term.cols, handle.term.rows).catch(() => {})
      handle.term.focus()
    })
    return () => cancelAnimationFrame(raf)
  }, [active, session.id, registry])

  return <div className="terminal-xterm-inner" ref={hostRef} />
}

export function TerminalPanel() {
  const root = useWorkspaceRoot()
  const [tabs, setTabs] = useState<TerminalTabsState>(emptyTerminalTabs)
  const tabsRef = useRef(tabs)
  tabsRef.current = tabs
  const registry = useRef(new Map<string, TermHandle>())
  const mountedRef = useRef(true)
  const rootRef = useRef(root)
  rootRef.current = root
  const autoOpenedForRef = useRef<string | null>(null)

  // Global pty dispatch: subscribe once, route by pty id. Exit also
  // marks the tab in the pure state so its label shows the exit code.
  useEffect(() => {
    mountedRef.current = true
    const offData = window.api.pty.onData(({ id, data }) => {
      registry.current.get(id)?.term.write(data)
    })
    const offExit = window.api.pty.onExit(({ id, exitCode }) => {
      registry.current.get(id)?.term.write(`\r\n[session exited: ${exitCode}]\r\n`)
      setTabs((prev) => markTerminalExited(prev, id, exitCode))
    })
    return () => {
      mountedRef.current = false
      offData()
      offExit()
      // Panel unmount kills every live session — no orphaned shells.
      for (const s of tabsRef.current.sessions) void window.api.pty.kill(s.id).catch(() => {})
    }
  }, [])

  const openTab = useCallback(async () => {
    if (!root) return
    try {
      const { id, backend } = await window.api.pty.create(root, 80, 24)
      // Panel unmounted or workspace switched while the shell spawned:
      // don't adopt a session that belongs to the old workspace.
      if (!mountedRef.current || rootRef.current !== root) { void window.api.pty.kill(id).catch(() => {}); return }
      setTabs((prev) => addTerminalSession(prev, { id, cwd: root, backend }))
    } catch (e) {
      notify({ kind: "error", title: "Terminal failed to start", body: e instanceof Error ? e.message : String(e) })
    }
  }, [root])
  const openTabRef = useRef(openTab)
  openTabRef.current = openTab

  // Workspace changes reset the panel: kill the old workspace's shells,
  // then auto-open one tab in the new workspace (once per workspace).
  useEffect(() => {
    if (!root) return
    if (autoOpenedForRef.current !== null && autoOpenedForRef.current !== root) {
      for (const s of tabsRef.current.sessions) void window.api.pty.kill(s.id).catch(() => {})
      setTabs(emptyTerminalTabs)
    }
    if (autoOpenedForRef.current !== root) {
      autoOpenedForRef.current = root
      void openTabRef.current()
    }
  }, [root])

  const closeTab = useCallback((id: string) => {
    void window.api.pty.kill(id).catch(() => {})
    setTabs((prev) => closeTerminalSession(prev, id))
  }, [])

  const active = activeTerminalSession(tabs)

  return (
    <div className="terminal-host">
      <div className="ide-tree-head">
        <Heading level={3}>Terminal</Heading>
        <Text type="supporting">{active ? (active.backend === "pipe" ? "Basic shell — no PTY available" : active.backend === "pty" ? "Shell" : "Starting…") : "No session"} · {root ? (root.split("/").filter(Boolean).pop() ?? root) : "no workspace"}</Text>
      </div>
      {tabs.sessions.length > 0 ? (
        <div className="ide-tabs" role="tablist">
          {tabs.sessions.map((s) => (
            <button key={s.id} role="tab" aria-selected={tabs.activeId === s.id}
              className={`ide-tab${tabs.activeId === s.id ? " ide-tab-active" : ""}${s.exitCode !== null ? " terminal-tab-exited" : ""}`}
              onClick={() => setTabs((prev) => activateTerminalSession(prev, s.id))} title={s.cwd}>
              <span>{terminalTabLabel(s)}</span>
              <span className="ide-tab-close" role="button" aria-label={`Close ${s.title}`}
                onClick={(e) => { e.stopPropagation(); closeTab(s.id) }}><X size={12} /></span>
            </button>
          ))}
          <button type="button" className="icon-btn" aria-label="New terminal tab" title="New terminal tab"
            onClick={() => void openTab()} disabled={!root}><Plus size={14} /></button>
        </div>
      ) : null}
      {tabs.sessions.map((s) => (
        <div key={s.id} className="terminal-xterm" style={{ display: tabs.activeId === s.id ? undefined : "none" }}>
          <TerminalView session={s} active={tabs.activeId === s.id} registry={registry} />
        </div>
      ))}
      {tabs.sessions.length === 0 ? (
        <div className="ide-empty">
          {root ? (
            <Button label="New terminal" onClick={() => void openTab()} />
          ) : (
            <Text type="supporting">Open a workspace to start a terminal.</Text>
          )}
        </div>
      ) : null}
    </div>
  )
}
