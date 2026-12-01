import { create } from "zustand"
import { pickActiveProject, type ShellProject } from "./project-select"

export type SectionId =
  | "agents" | "workspace" | "terminal" | "runs" | "review" | "skills"
  | "scheduled" | "runtime" | "telegram" | "browser-agent" | "settings"
  | "memory" | "plans"

export type ThemeMode = "system" | "light" | "dark"

export type Toast = { id: number; kind: "success" | "error" | "info"; title: string; body?: string }

type ShellState = {
  section: SectionId
  setSection: (s: SectionId) => void
  paletteOpen: boolean
  setPaletteOpen: (open: boolean) => void
  themeMode: ThemeMode
  setThemeMode: (m: ThemeMode) => void
  toasts: Toast[]
  pushToast: (t: Omit<Toast, "id">) => void
  dismissToast: (id: number) => void
  projects: ShellProject[]
  activeProjectId: string | null
  setProjects: (projects: ShellProject[], activeId?: string | null) => void
  selectProject: (id: string) => void
}

let toastSeq = 1

export const useShell = create<ShellState>((set, get) => ({
  section: "agents",
  setSection: (section) => set({ section }),
  paletteOpen: false,
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  themeMode: "system",
  setThemeMode: (themeMode) => {
    set({ themeMode })
    void window.api.store.set("ui.themeMode", themeMode).catch(() => {})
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
}))

/** Single notification bus for the React shell (replaces per-view notice signals). */
export const notify = (t: Omit<Toast, "id">) => useShell.getState().pushToast(t)
