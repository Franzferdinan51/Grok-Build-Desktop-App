import { create } from "zustand"
import { pickActiveProject, type ShellProject } from "./project-select"

export type SectionId =
  | "agents" | "workspace" | "terminal" | "runs" | "review" | "skills"
  | "scheduled" | "runtime" | "telegram" | "browser-agent" | "settings"
  | "memory" | "plans"

export type ThemeMode = "system" | "light" | "dark"
/** Transcript process-group density (DSH "Work details", P3). */
export type WorkDetails = "standard" | "detailed"

export type Toast = { id: number; kind: "success" | "error" | "info"; title: string; body?: string }

type ShellState = {
  section: SectionId
  setSection: (s: SectionId) => void
  paletteOpen: boolean
  setPaletteOpen: (open: boolean) => void
  themeMode: ThemeMode
  setThemeMode: (m: ThemeMode) => void
  workDetails: WorkDetails
  setWorkDetails: (mode: WorkDetails) => void
  toasts: Toast[]
  pushToast: (t: Omit<Toast, "id">) => void
  dismissToast: (id: number) => void
  projects: ShellProject[]
  activeProjectId: string | null
  setProjects: (projects: ShellProject[], activeId?: string | null) => void
  selectProject: (id: string) => void
  /** Incremented by palette/menu "New chat" actions; AgentsWindow
   *  watches it and starts a fresh session (UX redesign: cross-view
   *  actions go through the shell store, not prop drilling). */
  newChatNonce: number
  requestNewChat: () => void
  /** Incremented by the palette's "Toggle sidebar" action; AppShell
   *  watches it and dispatches its sidebar reducer (same cross-view
   *  action pattern as New chat). */
  sidebarToggleNonce: number
  requestSidebarToggle: () => void
  /** Set by the palette's "Check app health": the Settings panel opens
   *  on this tab, then clears the request. */
  settingsTabRequest: string | null
  requestSettingsTab: (tab: string) => void
  clearSettingsTabRequest: () => void
  /** Label of the currently running agent run, shown in the status
   *  bar; null when idle. Set by AgentsWindow (UX redesign). */
  activeRunLabel: string | null
  setActiveRunLabel: (label: string | null) => void
}

let toastSeq = 1

export const useShell = create<ShellState>((set, get) => ({
  section: "agents",
  setSection: (section) => set({ section }),
  paletteOpen: false,
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  themeMode: "system",
  workDetails: "standard",
  setThemeMode: (themeMode) => {
    set({ themeMode })
    void window.api.store.set("ui.themeMode", themeMode).catch(() => {})
  },
  setWorkDetails: (workDetails) => {
    set({ workDetails })
    void window.api.store.set("ui.workDetails", workDetails).catch(() => {})
  },
  toasts: [],
  pushToast: (t) => {
    const id = toastSeq++
    set((s) => ({ toasts: [...s.toasts, { ...t, id }] }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), 6000)
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
  projects: [],
  activeProjectId: null,
  setProjects: (projects, activeId) => set((s) => ({
    projects,
    activeProjectId: activeId !== undefined ? activeId : (s.activeProjectId && projects.some((p) => p.id === s.activeProjectId) ? s.activeProjectId : (projects[0]?.id ?? null)),
  })),
  selectProject: (id) => {
    const project = get().projects.find((p) => p.id === id)
    set({ activeProjectId: id })
    if (project && typeof window !== "undefined") {
      void window.api.store.set("ui.activeProjectId", id).catch(() => {})
      void window.api.store.set("workspace.last", project.path).catch(() => {})
    }
  },
  newChatNonce: 0,
  requestNewChat: () => set((s) => ({ section: "agents", newChatNonce: s.newChatNonce + 1 })),
  sidebarToggleNonce: 0,
  requestSidebarToggle: () => set((s) => ({ sidebarToggleNonce: s.sidebarToggleNonce + 1 })),
  settingsTabRequest: null,
  requestSettingsTab: (tab) => set({ section: "settings", settingsTabRequest: tab }),
  clearSettingsTabRequest: () => set({ settingsTabRequest: null }),
  activeRunLabel: null,
  setActiveRunLabel: (activeRunLabel) => set({ activeRunLabel }),
}))

/** Single notification bus for the React shell (replaces per-view notice signals). */
export const notify = (t: Omit<Toast, "id">) => useShell.getState().pushToast(t)

export { pickActiveProject }
export type { ShellProject }
