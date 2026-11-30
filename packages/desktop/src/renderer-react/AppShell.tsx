import { useEffect, useState, lazy, Suspense } from "react"
import { Text } from "@astryxdesign/core/Text"
import { SECTIONS } from "./sections"
import { useShell, type SectionId } from "./store"
import { StatusBar } from "./StatusBar"
import { CommandPalette } from "./CommandPalette"
import { ToastHub } from "./ToastHub"
import { PlaceholderPanel, RunsPanel, RuntimePanel, ScheduledPanel, SettingsPanel, ExtensionsPanel, MemoryPanel, PlansPanel, BrowserPanel, TelegramPanel } from "./panels"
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
  const [projects, setProjects] = useState<{ id: string; name: string; branch?: string }[]>([])
  const [sidebarOpen, setSidebarOpen] = useState(true)

  useEffect(() => {
    window.api.projects.list().then((p) => setProjects(p.map((x) => ({ id: x.id, name: x.name, branch: x.branch })))).catch(() => {})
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
        setSidebarOpen((v) => !v)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [setPaletteOpen])

  return (
    <div className="shell">
      <nav className="rail" aria-label="Primary">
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
            {projects.length === 0 ? <Text type="supporting">No projects</Text> : projects.map((p) => (
              <div key={p.id} className="side-item-static">
                <Text>{p.name}</Text>
                {p.branch ? <Text type="supporting">{p.branch}</Text> : null}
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
