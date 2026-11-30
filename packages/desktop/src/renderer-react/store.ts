import { create } from "zustand"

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
}

let toastSeq = 1

export const useShell = create<ShellState>((set) => ({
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
}))

/** Single notification bus for the React shell (replaces per-view notice signals). */
export const notify = (t: Omit<Toast, "id">) => useShell.getState().pushToast(t)
