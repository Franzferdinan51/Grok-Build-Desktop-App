/**
 * project-select — pure project-switching logic for the React shell.
 *
 * The shell keeps the full project list plus the active project id in the
 * zustand store; every panel binds to the ACTIVE project instead of
 * projects[0]. Selection persists twice: as the project id
 * (ui.activeProjectId, React shell) and as the workspace path
 * (workspace.last, the classic shell's key) so both shells agree on the
 * last-used project. A stored project whose folder no longer exists on
 * disk stays listed (marked missing) but never becomes the workspace
 * binding — panels fall back to the first project that does exist.
 */
export type ShellProject = {
  id: string
  name: string
  path: string
  branch?: string
  exists: boolean
}

/** The selected project (may be missing on disk), else the first listed. */
export function pickActiveProject(projects: ShellProject[], activeId: string | null): ShellProject | null {
  if (!projects.length) return null
  return projects.find((p) => p.id === activeId) ?? projects[0]!
}

/** The project panels should bind to: the active one when it exists on disk, else the first existing one. */
export function activeWorkspaceProject(projects: ShellProject[], activeId: string | null): ShellProject | null {
  const active = pickActiveProject(projects, activeId)
  if (active?.exists) return active
  return projects.find((p) => p.exists) ?? null
}

/** Initial selection on shell load: stored id, then classic workspace path, then first existing project. */
export function resolveInitialActiveId(projects: ShellProject[], storedId: string | null, storedPath: string | null): string | null {
  if (!projects.length) return null
  if (storedId && projects.some((p) => p.id === storedId)) return storedId
  if (storedPath) {
    const byPath = projects.find((p) => p.path === storedPath)
    if (byPath) return byPath.id
  }
  return (projects.find((p) => p.exists) ?? projects[0]!).id
}
