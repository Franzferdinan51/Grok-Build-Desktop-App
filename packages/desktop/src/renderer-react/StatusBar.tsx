import { useEffect, useState } from "react"
import { HStack } from "@astryxdesign/core/HStack"
import { Text } from "@astryxdesign/core/Text"
import { StatusDot } from "@astryxdesign/core/StatusDot"
import { Spinner } from "@astryxdesign/core/Spinner"
import { useShell } from "./store"
import { pickActiveProject } from "./project-select"
import { shortVersion } from "./status-format"
import { statusPollIntervalMs } from "./poll-policy"

type Snapshot = {
  backend?: Awaited<ReturnType<typeof window.api.backend.status>>
  systemone?: Awaited<ReturnType<typeof window.api.systemone.status>>
  studio?: Awaited<ReturnType<typeof window.api.localStudio.status>>
  project?: { branch?: string; name: string } | null
}

function dotVariant(ok: boolean | undefined) {
  return ok === undefined ? "neutral" : ok ? "success" : "error"
}

/** Push-style status hub (renderer side): one poller feeds the whole shell;
 *  30 s cadence while visible, backing off to 180 s while hidden
 *  (poll-policy.ts; the poll body also no-ops while hidden).
 *  UX redesign: the bar is glanceable — a dot + a short label per service,
 *  no commit hashes (full versions live in Settings → Health), and a live
 *  run indicator that jumps back to Agents when a run is active. */
export function StatusBar() {
  const [snap, setSnap] = useState<Snapshot>({})
  const activeRunLabel = useShell((s) => s.activeRunLabel)
  const setSection = useShell((s) => s.setSection)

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
    let id = window.setInterval(() => void poll(), statusPollIntervalMs(document.hidden))
    const onVis = () => {
      window.clearInterval(id)
      id = window.setInterval(() => void poll(), statusPollIntervalMs(document.hidden))
      if (!document.hidden) void poll()
    }
    document.addEventListener("visibilitychange", onVis)
    return () => {
      window.clearInterval(id)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [])

  const { backend, systemone, studio, project } = snap
  return (
    <footer className="status-bar">
      <HStack gap={4} align="center">
        <HStack gap={2} align="center">
          <StatusDot variant={dotVariant(backend?.available)} label="grok-local status" />
          <Text type="supporting">grok-local {shortVersion(backend?.version)}</Text>
        </HStack>
        <HStack gap={2} align="center">
          <StatusDot variant={dotVariant(systemone?.shimHealthy)} label="SystemOne status" />
          <Text type="supporting">SystemOne · {systemone?.modelSelection ?? "—"} / thinking {systemone?.thinking ?? "—"}</Text>
        </HStack>
        <HStack gap={2} align="center">
          <StatusDot variant={dotVariant(studio?.lmStudio?.reachable)} label="LM Studio status" />
          <Text type="supporting">LM Studio {studio?.lmStudio ? `${studio.lmStudio.loaded}/${studio.lmStudio.total} loaded` : ""}</Text>
        </HStack>
        <div style={{ marginLeft: "auto" }}>
          <HStack gap={4} align="center">
            {activeRunLabel ? (
              <button className="status-run" onClick={() => setSection("agents")} title="Jump to the running session">
                <Spinner size="sm" />
                <Text type="supporting">Running — {activeRunLabel}</Text>
              </button>
            ) : null}
            {project ? <Text type="supporting">{project.name}{project.branch ? ` · ${project.branch}` : ""}</Text> : null}
          </HStack>
        </div>
      </HStack>
    </footer>
  )
}
