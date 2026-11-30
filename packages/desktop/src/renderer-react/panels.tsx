import { useCallback, useEffect, useState } from "react"
import { VStack } from "@astryxdesign/core/VStack"
import { HStack } from "@astryxdesign/core/HStack"
import { Heading } from "@astryxdesign/core/Heading"
import { Text } from "@astryxdesign/core/Text"
import { Card } from "@astryxdesign/core/Card"
import { Button } from "@astryxdesign/core/Button"
import { RefreshCw } from "lucide-react"
import { SECTIONS } from "./sections"
import { notify, useShell, type SectionId, type ThemeMode } from "./store"

export function PlaceholderPanel({ section }: { section: SectionId }) {
  const def = SECTIONS.find((s) => s.id === section)
  return (
    <VStack gap={3} padding={6}>
      <Heading level={1}>{def?.label}</Heading>
      <Text type="supporting">
        This surface migrates in {def?.phase} of the modernization program. The Solid renderer
        (default UI) still carries it until the React shell reaches parity.
      </Text>
    </VStack>
  )
}

export function LegacyAgentsPanel() {
  const [backend, setBackend] = useState<Awaited<ReturnType<typeof window.api.backend.status>> | null>(null)
  const [systemone, setSystemone] = useState<Awaited<ReturnType<typeof window.api.systemone.status>> | null>(null)

  const refresh = useCallback(async () => {
    try {
      const [b, s] = await Promise.all([window.api.backend.status(), window.api.systemone.status()])
      setBackend(b)
      setSystemone(s)
    } catch (e) {
      notify({ kind: "error", title: "Status probe failed", body: e instanceof Error ? e.message : String(e) })
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  return (
    <VStack gap={4} padding={6}>
      <Heading level={1}>Agents</Heading>
      <Text type="supporting">The Agents Window (concurrent runs, structured cards, composer) lands in Phase 2. Live status below is real, from the preload API.</Text>
      <Card padding={4}>
        <VStack gap={2}>
          <Heading level={2}>grok-local backend</Heading>
          <Text>{backend ? (backend.available ? `Available — ${backend.command} ${backend.version ?? ""}`.trim() : `Unavailable — ${backend.error ?? backend.command}`) : "Probing…"}</Text>
          <Button label="Refresh status" icon={<RefreshCw size={14} />} onClick={() => void refresh()} />
        </VStack>
      </Card>
      <Card padding={4}>
        <VStack gap={2}>
          <Heading level={2}>SystemOne decision layer</Heading>
          <Text>{systemone ? `Shim ${systemone.shimHealthy ? "healthy" : "down"} at ${systemone.shimUrl} · decision ${systemone.decisionModel} / fast ${systemone.fastModel} · model_selection ${systemone.modelSelection} · thinking ${systemone.thinking}` : "Probing…"}</Text>
        </VStack>
      </Card>
    </VStack>
  )
}

function useList<T>(fn: () => Promise<T[]>) {
  const [items, setItems] = useState<T[] | null>(null)
  useEffect(() => {
    let live = true
    fn().then((v) => { if (live) setItems(v) }).catch(() => { if (live) setItems([]) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return items
}

function cleanRunTitle(prompt: string): string {
  const firstLine = prompt.split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? ""
  const cut = firstLine.split(" ## ")[0].trim()
  return (cut || firstLine).slice(0, 90)
}

export function RunsPanel() {
  const runs = useList(() => window.api.grokRuns.list())
  return (
    <VStack gap={3} padding={6}>
      <Heading level={1}>Runs</Heading>
      {runs === null ? <Text>Loading…</Text> : runs.length === 0 ? <Text type="supporting">No runs yet.</Text> :
        runs.slice(0, 20).map((r) => (
          <Card key={r.id} padding={3}>
            <Text weight="semibold">{r.status}</Text>{" "}
            <Text>{cleanRunTitle(r.prompt)}</Text>{" "}
            <Text type="supporting">{r.model ?? ""} · {new Date(r.startedAt).toLocaleString()}</Text>
          </Card>
        ))}
    </VStack>
  )
}

export function SkillsPanel() {
  const skills = useList(() => window.api.skills.list())
  return (
    <VStack gap={3} padding={6}>
      <Heading level={1}>Skills</Heading>
      {skills === null ? <Text>Loading…</Text> : skills.length === 0 ? <Text type="supporting">No skills found.</Text> :
        skills.map((s) => (
          <Card key={s.path} padding={3}>
            <Text weight="semibold">{s.name}</Text>{" "}
            <Text type="supporting">{s.scope} · {s.description}</Text>
          </Card>
        ))}
    </VStack>
  )
}

export function ScheduledPanel() {
  const tasks = useList(() => window.api.schedules.list())
  return (
    <VStack gap={3} padding={6}>
      <Heading level={1}>Scheduled</Heading>
      {tasks === null ? <Text>Loading…</Text> : tasks.length === 0 ? <Text type="supporting">No scheduled tasks.</Text> :
        tasks.map((t) => (
          <Card key={t.id} padding={3}>
            <Text weight="semibold">{t.name}</Text>{" "}
            <Text type="supporting">{t.enabled ? "enabled" : "disabled"} · next {new Date(t.nextRunAt).toLocaleString()}</Text>
          </Card>
        ))}
    </VStack>
  )
}

export function HealthPanel() {
  const [data, setData] = useState<{
    backend: Awaited<ReturnType<typeof window.api.backend.status>>
    models: Awaited<ReturnType<typeof window.api.backend.models>>
    systemone: Awaited<ReturnType<typeof window.api.systemone.status>>
    studio: Awaited<ReturnType<typeof window.api.localStudio.status>>
  } | null>(null)

  const refresh = useCallback(async () => {
    try {
      const [backend, models, systemone, studio] = await Promise.all([
        window.api.backend.status(),
        window.api.backend.models(),
        window.api.systemone.status(),
        window.api.localStudio.status(),
      ])
      setData({ backend, models, systemone, studio })
    } catch (e) {
      notify({ kind: "error", title: "Health probe failed", body: e instanceof Error ? e.message : String(e) })
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const row = (label: string, ok: boolean, detail: string) => (
    <Card key={label} padding={3} variant={ok ? "green" : "red"}>
      <Text weight="semibold">{label}</Text>{" "}
      <Text>{ok ? "OK" : "Problem"} — {detail}</Text>
    </Card>
  )

  return (
    <VStack gap={3}>
      <Heading level={2}>Health (onboard checks)</Heading>
      <Text type="supporting">Same checks the grok-local onboard wizard runs, read-only via the preload API.</Text>
      {data ? (
        <>
          {row("grok-local CLI", data.backend.available, `${data.backend.command} ${data.backend.version ?? ""}`.trim())}
          {row("Model catalog", data.models.models.length > 0, `${data.models.models.length} models · default ${data.models.defaultModel ?? "—"}`)}
          {row("SystemOne shim", data.systemone.shimHealthy, `${data.systemone.shimUrl} · ${data.systemone.decisionModel} / ${data.systemone.fastModel}`)}
          {row("LM Studio", data.studio.lmStudio.reachable, `${data.studio.lmStudio.baseUrl} · ${data.studio.lmStudio.loaded} loaded / ${data.studio.lmStudio.total} models`)}
          {data.studio.configured ? row("Local Studio controller", data.studio.reachable, data.studio.baseUrl) : null}
        </>
      ) : <Text>Probing…</Text>}
      <Button label="Re-run checks" icon={<RefreshCw size={14} />} onClick={() => void refresh()} />
    </VStack>
  )
}

export function SettingsPanel() {
  const themeMode = useShell((s) => s.themeMode)
  const setThemeMode = useShell((s) => s.setThemeMode)
  return (
    <VStack gap={5} padding={6}>
      <Heading level={1}>Settings</Heading>
      <VStack gap={2}>
        <Heading level={2}>Appearance</Heading>
        <Text type="supporting">Astryx neutral theme mode.</Text>
        <HStack gap={1} role="group" aria-label="Theme mode">
          {(["system", "light", "dark"] as ThemeMode[]).map((m) => (
            <Button key={m} label={m} variant={themeMode === m ? "primary" : "secondary"} aria-pressed={themeMode === m} onClick={() => setThemeMode(m)} />
          ))}
        </HStack>
      </VStack>
      <HealthPanel />
    </VStack>
  )
}

/** Shape of ~/.grok-local/systemone-last-route.json as written by grok-local. */
type LastRoute = {
  ts?: number
  tier?: string
  routed_effort?: string
  thinking_applied?: string
  thinking_mode?: string
  model_selection?: string
  model_advisory?: string | null
  model_selected?: string | null
  second_opinion?: unknown
  d1_decision?: unknown
  confidence?: number
  source?: string
  model_ranking?: string[]
  uncertain?: boolean
  prune_note?: string | null
  route_error?: string | null
}

function routeRow(label: string, value: string) {
  return (
    <HStack key={label} gap={2}>
      <Text weight="semibold">{label}</Text>
      <Text>{value}</Text>
    </HStack>
  )
}

/**
 * SystemOne / D1 panel (Phase 4, item 1). Read-only by design: the pins
 * live in ~/.grok-local/config.toml [systemone] and this panel never
 * writes them — model_selection stays pinned unless Duckets edits the
 * config himself. Data is the existing systemone:status IPC only.
 */
export function RuntimePanel() {
  const [status, setStatus] = useState<Awaited<ReturnType<typeof window.api.systemone.status>> | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setStatus(await window.api.systemone.status())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const route = (status?.lastDecision ?? null) as LastRoute | null

  return (
    <VStack gap={4} padding={6}>
      <HStack gap={3} align="center">
        <Heading level={1}>Runtime — SystemOne / D1</Heading>
        <Button label="Refresh" icon={<RefreshCw size={14} />} onClick={() => void refresh()} />
      </HStack>
      {error ? <Text>Probe failed — {error}</Text> : null}
      {!status && !error ? <Text>Probing…</Text> : null}
      {status ? (
        <>
          <Card padding={4} variant={status.shimHealthy ? "green" : "red"}>
            <VStack gap={2}>
              <Heading level={2}>Decision shim</Heading>
              {routeRow("Health", status.shimHealthy ? "healthy" : "down")}
              {routeRow("URL", status.shimUrl)}
              <Text type="supporting">The shim is a local HTTP service (SystemOne). This panel only reads its /healthz liveness — it never calls a decision endpoint or a model.</Text>
            </VStack>
          </Card>
          <Card padding={4}>
            <VStack gap={2}>
              <Heading level={2}>D1 decision pair</Heading>
              {routeRow("Decision model", status.decisionModel)}
              {routeRow("Fast model", status.fastModel)}
              <Text type="supporting">The pair (d1-2b / d1-omni-2b) is a grok-local constant; the shim health endpoint does not report it.</Text>
            </VStack>
          </Card>
          <Card padding={4}>
            <VStack gap={2}>
              <Heading level={2}>Pins (read-only)</Heading>
              {routeRow("model_selection", status.modelSelection)}
              {routeRow("thinking", status.thinking)}
              <Text type="supporting">
                Pins are read from ~/.grok-local/config.toml [systemone] and shown read-only. To change them, edit that file
                (model_selection = "pinned" | "auto"; thinking = "auto" or a level) and restart grok-local. There is no write
                path from this UI on purpose: model_selection stays pinned by default and auto is advisory only — it never
                loads or unloads models.
              </Text>
            </VStack>
          </Card>
          <Card padding={4}>
            <VStack gap={2}>
              <Heading level={2}>Last decision / route evidence</Heading>
              {route ? (
                <>
                  {route.ts ? routeRow("When", new Date(route.ts * 1000).toLocaleString()) : null}
                  {routeRow("Source", route.source ?? "—")}
                  {routeRow("Tier / routed effort", `${route.tier ?? "—"} / ${route.routed_effort ?? "—"}`)}
                  {routeRow("Thinking applied", `${route.thinking_applied ?? "—"} (mode ${route.thinking_mode ?? "—"})`)}
                  {routeRow("Model selection", route.model_selection ?? "—")}
                  {route.model_advisory ? routeRow("Advisory model", route.model_advisory) : null}
                  {route.model_selected ? routeRow("Selected model", route.model_selected) : null}
                  {typeof route.confidence === "number" ? routeRow("Confidence", route.confidence.toFixed(3)) : null}
                  {routeRow("Uncertain", route.uncertain ? "yes — /decide tie-break eligible" : "no")}
                  {route.model_ranking?.length ? routeRow("Ranking", route.model_ranking.join(", ")) : null}
                  {route.d1_decision != null ? routeRow("/decide tie-break", typeof route.d1_decision === "string" ? route.d1_decision : JSON.stringify(route.d1_decision)) : null}
                  {route.second_opinion != null ? routeRow("Second opinion", typeof route.second_opinion === "string" ? route.second_opinion : JSON.stringify(route.second_opinion)) : null}
                  {route.prune_note ? routeRow("Prune note", route.prune_note) : null}
                  {route.route_error ? routeRow("Route error", route.route_error) : null}
                  <Text type="supporting">Evidence from ~/.grok-local/systemone-last-route.json — the last route the CLI recorded. The /decide tie-break fires in-loop only when the router is uncertain and thinking is auto; when no tie-break ran, the fields above say so rather than inventing one.</Text>
                </>
              ) : (
                <Text type="supporting">No route evidence file yet (~/.grok-local/systemone-last-route.json). It appears after grok-local routes a run through SystemOne.</Text>
              )}
            </VStack>
          </Card>
        </>
      ) : null}
    </VStack>
  )
}
