import { useEffect, useState } from "react"
import { HStack } from "@astryxdesign/core/HStack"
import { Text } from "@astryxdesign/core/Text"
import { useShell } from "./store"
import { pickActiveProject } from "./project-select"

type Snapshot = {
  backend?: Awaited<ReturnType<typeof window.api.backend.status>>
  systemone?: Awaited<ReturnType<typeof window.api.systemone.status>>
  studio?: Awaited<ReturnType<typeof window.api.localStudio.status>>
  project?: { branch?: string; name: string } | null
}

function dot(ok: boolean | undefined) {
  return ok === undefined ? "…" : ok ? "●" : "○"
}

/** Push-style status hub (renderer side): one poller feeds the whole shell;
    30 s cadence, paused while hidden — same discipline as the Solid shell. */
export function StatusBar() {
  const [snap, setSnap] = useState<Snapshot>({})

  useEffect(() => {
    let busy = false
    const poll = async () => {
      if (busy || document.hidden) return
      busy = true
      try {
        const [backend, systemone, studio, projects] = await Promise.all([
          window.api.backend.status(),
          window.api.systemone.status(),
          window.api.localStudio.status(),
          window.api.projects.list(),
        ])
        const shell = useShell.getState()
        setSnap({ backend, systemone, studio, project: pickActiveProject(projects, shell.activeProjectId) ?? projects[0] ?? null })
      } catch {
        /* status bar is best-effort; panels surface real errors */
      } finally {
        busy = false
      }
    }
    void poll()
    const id = setInterval(() => void poll(), 30_000)
    const onVis = () => { if (!document.hidden) void poll() }
    document.addEventListener("visibilitychange", onVis)
    return () => {
      clearInterval(id)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [])

  const { backend, systemone, studio, project } = snap
  return (
    <footer className="status-bar">
      <HStack gap={4} align="center">
        <Text type="supporting">{dot(backend?.available)} grok-local {backend?.version ?? ""}</Text>
        <Text type="supporting">{dot(systemone?.shimHealthy)} SystemOne · {systemone?.modelSelection ?? "—"} / thinking {systemone?.thinking ?? "—"}</Text>
        <Text type="supporting">{dot(studio?.lmStudio?.reachable)} LM Studio {studio?.lmStudio ? `${studio.lmStudio.loaded}/${studio.lmStudio.total} loaded` : ""}</Text>
        {project ? <Text type="supporting">{project.name}{project.branch ? ` · ${project.branch}` : ""}</Text> : null}
      </HStack>
    </footer>
  )
}
