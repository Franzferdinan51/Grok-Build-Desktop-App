import { useEffect, useReducer, useState, lazy, Suspense } from "react"
import { Menu } from "lucide-react"
import { initialSidebarState, sidebarReducer } from "./sidebar-state"
import { Text } from "@astryxdesign/core/Text"
import { SECTIONS } from "./sections"
import { useShell, type SectionId } from "./store"
import { StatusBar } from "./StatusBar"
import { CommandPalette } from "./CommandPalette"
import { ToastHub } from "./ToastHub"
import { PlaceholderPanel, RunsPanel, RuntimePanel, ScheduledPanel, SettingsPanel, ExtensionsPanel, MemoryPanel, PlansPanel, BrowserPanel, TelegramPanel } from "./panels"
import { notify } from "./store"
import { resolveInitialActiveId, type ShellProject } from "./project-select"
import { AgentsWindow } from "./AgentsWindow"
const WorkspacePanel = lazy(() => import("./WorkspacePanel").then((m) => ({ default: m.WorkspacePanel })))
const ReviewPanel = lazy(() => import("./ReviewPanel").then((m) => ({ default: m.ReviewPanel })))
const TerminalPanel = lazy(() => import("./TerminalPanel").then((m) => ({ default: m.TerminalPanel })))

function Panel({ section }: { section: SectionId }) {
  switch (section) {
    case "agents": return <AgentsWindow />
    case "workspace": return <WorkspacePanel />
    case "review": return <ReviewPanel />
    case "terminal": return <TerminalPanel />
    case "runs": return <RunsPanel />
    case "skills": return <ExtensionsPanel />
    case "scheduled": return <ScheduledPanel />
    case "runtime": return <RuntimePanel />
    case "memory": return <MemoryPanel />
    case "plans": return <PlansPanel />
    case "browser-agent": return <BrowserPanel />
    case "telegram": return <TelegramPanel />
    case "settings": return <SettingsPanel />
    default: return <PlaceholderPanel section={section} />
  }
}

export function AppShell() {
  const section = useShell((s) => s.section)
  const setSection = useShell((s) => s.setSection)
  const setPaletteOpen = useShell((s) => s.setPaletteOpen)
  const setThemeMode = useShell((s) => s.setThemeMode)
  const projects = useShell((s) => s.projects)
  const activeProjectId = useShell((s) => s.activeProjectId)
  const setProjects = useShell((s) => s.setProjects)
  const selectProject = useShell((s) => s.selectProject)
  // Sidebar visibility: hamburger button + Cmd+B toggle it manually;
  // crossing into the narrow layout (<=760px, where CSS turns the sidebar
  // into a drawer) auto-collapses it, and widening restores it — unless
  // the user toggled it themselves (see sidebar-state.ts).
  const [sidebar, dispatchSidebar] = useReducer(
    sidebarReducer,
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 760px)").matches
      : false,
    initialSidebarState,
  )
  const sidebarOpen = sidebar.open

  useEffect(() => {
    void (async () => {
      try {
        const [list, storedId, storedPath] = await Promise.all([
          window.api.projects.list(),
          window.api.store.get<string>("ui.activeProjectId").catch(() => undefined),
          window.api.store.get<string>("workspace.last").catch(() => undefined),
        ])
        const mapped: ShellProject[] = list.map((x) => ({ id: x.id, name: x.name, path: x.path, branch: x.branch, exists: x.exists }))
        setProjects(mapped, resolveInitialActiveId(mapped, storedId ?? null, storedPath ?? null))
      } catch { /* sidebar is best-effort; panels surface real errors */ }
    })()
    window.api.store.get<string>("ui.themeMode").then((m) => {
      if (m === "light" || m === "dark" || m === "system") setThemeMode(m)
    }).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setPaletteOpen(!useShell.getState().paletteOpen)
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault()
        dispatchSidebar("toggle")
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [setPaletteOpen])

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return
    const mq = window.matchMedia("(max-width: 760px)")
    const onChange = (e: MediaQueryListEvent) => dispatchSidebar(e.matches ? "narrow" : "wide")
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])

  return (
    <div className="shell">
      <nav className="rail" aria-label="Primary">
        <button
          className="rail-btn rail-menu-btn"
          title="Toggle sidebar (⌘B)"
          aria-label="Toggle sidebar"
          aria-expanded={sidebarOpen}
          onClick={() => dispatchSidebar("toggle")}
        >
          <Menu size={19} />
        </button>
        <div className="rail-sep" aria-hidden="true" />
        {SECTIONS.map((s) => {
          const Icon = s.icon
          return (
            <button
              key={s.id}
              className={`rail-btn${section === s.id ? " rail-btn-active" : ""}`}
              title={s.label}
              aria-label={s.label}
              aria-current={section === s.id ? "page" : undefined}
              onClick={() => setSection(s.id)}
            >
              <Icon size={19} />
            </button>
          )
        })}
      </nav>
      {sidebarOpen ? (
        <aside className="sidebar">
          <Text weight="semibold">Grok Build</Text>
          <div className="sidebar-nav">
            {SECTIONS.map((s) => (
              <button key={s.id} className={`side-item${section === s.id ? " side-item-active" : ""}`} onClick={() => setSection(s.id)}>
                <Text>{s.label}</Text>
              </button>
            ))}
          </div>
          <Text type="supporting">Projects</Text>
          <div className="sidebar-nav">
            {projects.length === 0 ? <Text type="supporting">No projects yet</Text> : projects.map((p) => (
              <div key={p.id} className={`side-project${p.id === activeProjectId ? " side-project-active" : ""}`}>
                <button
                  className="side-project-main"
                  aria-current={p.id === activeProjectId ? "true" : undefined}
                  title={p.exists ? p.path : `Folder missing: ${p.path}`}
                  onClick={() => {
                    if (!p.exists) {
                      notify({ kind: "error", title: "Project folder is missing", body: `${p.path} no longer exists on disk. Remove it from the list or restore the folder.` })
                      return
                    }
                    selectProject(p.id)
                  }}
                >
                  <Text>{p.name}</Text>
                  {p.exists
                    ? (p.branch ? <Text type="supporting">{p.branch}</Text> : null)
                    : <span className="side-project-missing">Missing</span>}
                </button>
                {!p.exists ? (
                  <button
                    className="side-project-remove"
                    aria-label={`Remove missing project ${p.name}`}
                    title="Remove from list"
                    onClick={() => {
                      void window.api.projects.remove(p.id).then(async () => {
                        const list = await window.api.projects.list()
                        setProjects(list.map((x) => ({ id: x.id, name: x.name, path: x.path, branch: x.branch, exists: x.exists })))
                        notify({ kind: "info", title: "Project removed", body: p.name })
                      }).catch(() => {})
                    }}
                  >×</button>
                ) : null}
              </div>
            ))}
          </div>
          <Text type="supporting">⌘K palette · ⌘B sidebar</Text>
        </aside>
      ) : null}
      <main className="shell-main">
        <Suspense fallback={<Text>Loading…</Text>}><Panel section={section} /></Suspense>
      </main>
      <StatusBar />
      <CommandPalette />
      <ToastHub />
    </div>
  )
}
