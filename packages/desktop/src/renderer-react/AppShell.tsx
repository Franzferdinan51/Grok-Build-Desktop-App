import { useEffect, useReducer, useRef, lazy, Suspense } from "react"
import { Folder, X } from "lucide-react"
import { initialSidebarState, sidebarReducer } from "./sidebar-state"
import { Text } from "@astryxdesign/core/Text"
import { Badge } from "@astryxdesign/core/Badge"
import { SideNav, SideNavHeading, SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav"
import { SECTION_GROUPS, SETTINGS_SECTION } from "./sections"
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
  // Sidebar collapse: the Astryx SideNav is ONE navigation surface in
  // two widths (labelled / icon rail) — the hamburger button, Cmd+B and
  // the narrow-window auto-collapse all drive the same reducer state
  // (sidebar-state.ts), and SideNav renders collapsed from it.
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
    window.api.store.get<string>("ui.workDetails").then((m) => {
      if (m === "standard" || m === "detailed") useShell.getState().setWorkDetails(m)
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

  // Palette "Toggle sidebar" arrives via the shell store nonce; the
  // sidebar reducer itself stays local to the shell.
  const sidebarToggleNonce = useShell((s) => s.sidebarToggleNonce)
  const firstToggleNonce = useRef(sidebarToggleNonce)
  useEffect(() => {
    if (sidebarToggleNonce !== firstToggleNonce.current) dispatchSidebar("toggle")
  }, [sidebarToggleNonce])

  const removeMissingProject = (p: ShellProject) => {
    void window.api.projects.remove(p.id).then(async () => {
      const list = await window.api.projects.list()
      setProjects(list.map((x) => ({ id: x.id, name: x.name, path: x.path, branch: x.branch, exists: x.exists })))
      notify({ kind: "info", title: "Project removed", body: p.name })
    }).catch(() => {})
  }

  const SettingsIcon = SETTINGS_SECTION.icon

  return (
    <div className={sidebarOpen ? "shell shell-nav-open" : "shell"}>
      <div className="shell-nav">
        <SideNav
          collapsible={{
            isCollapsed: !sidebarOpen,
            onCollapsedChange: () => dispatchSidebar("toggle"),
            hasButton: true,
            buttonLabel: "Toggle sidebar (⌘B)",
          }}
          header={<SideNavHeading heading="Grok Build" />}
          footer={
            <>
              {sidebarOpen ? (
                <div className="side-hints">
                  <Text type="supporting">⌘K palette · ⌘B sidebar</Text>
                </div>
              ) : null}
              <SideNavItem
              label={SETTINGS_SECTION.label}
              icon={<SettingsIcon size={18} />}
              isSelected={section === "settings"}
              onClick={() => setSection("settings")}
              />
            </>
          }
        >
          {SECTION_GROUPS.map((group) => (
            <SideNavSection key={group.title} title={group.title}>
              {group.sections.map((s) => {
                const Icon = s.icon
                return (
                  <SideNavItem
                    key={s.id}
                    label={s.label}
                    icon={<Icon size={18} />}
                    isSelected={section === s.id}
                    onClick={() => setSection(s.id)}
                  />
                )
              })}
            </SideNavSection>
          ))}
          <SideNavSection title="Projects">
            {projects.length === 0 ? (
              <SideNavItem label="No projects yet" isDisabled />
            ) : projects.map((p) => (
              <SideNavItem
                key={p.id}
                label={p.name}
                icon={<Folder size={18} />}
                isSelected={p.id === activeProjectId}
                onClick={() => {
                  if (!p.exists) {
                    notify({ kind: "error", title: "Project folder is missing", body: `${p.path} no longer exists on disk. Remove it from the list or restore the folder.` })
                    return
                  }
                  selectProject(p.id)
                }}
                endContent={p.exists
                  ? (p.branch ? <Text type="supporting">{p.branch}</Text> : undefined)
                  : <Badge variant="warning" label="Missing" />}
                actions={!p.exists ? (
                  <button
                    className="side-project-remove"
                    aria-label={`Remove missing project ${p.name}`}
                    title="Remove from list"
                    onClick={() => removeMissingProject(p)}
                  >
                    <X size={14} />
                  </button>
                ) : undefined}
              />
            ))}
          </SideNavSection>
        </SideNav>
      </div>
      <main className="shell-main">
        <Suspense fallback={<Text>Loading…</Text>}><Panel section={section} /></Suspense>
      </main>
      <StatusBar />
      <CommandPalette />
      <ToastHub />
    </div>
  )
}
