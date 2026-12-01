/**
 * sidebar-state.ts — pure state machine for the shell sidebar.
 *
 * The sidebar can be toggled manually (hamburger button or ⌘B) and is
 * auto-collapsed by the shell when the window crosses into the narrow
 * layout (≤760px, where CSS takes it out of the grid and it becomes a
 * drawer). `autoCollapsed` remembers that the *shell* closed it, so
 * widening the window restores it; a manual toggle always wins and
 * clears the memory.
 */
export type SidebarEvent = "toggle" | "narrow" | "wide"

export interface SidebarState {
  open: boolean
  autoCollapsed: boolean
}

export function initialSidebarState(narrow: boolean): SidebarState {
  return narrow ? { open: false, autoCollapsed: true } : { open: true, autoCollapsed: false }
}

export function sidebarReducer(state: SidebarState, event: SidebarEvent): SidebarState {
  switch (event) {
    case "toggle":
      return { open: !state.open, autoCollapsed: false }
    case "narrow":
      return state.open ? { open: false, autoCollapsed: true } : state
    case "wide":
      return state.autoCollapsed ? { open: true, autoCollapsed: false } : state
  }
}
