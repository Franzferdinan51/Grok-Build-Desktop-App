import { useCallback, useEffect, useState } from "react"
import { VStack } from "@astryxdesign/core/VStack"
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
        <Text type="supporting">Astryx neutral theme mode. Full settings migration lands in Phase 4.</Text>
        {(["system", "light", "dark"] as ThemeMode[]).map((m) => (
          <Button key={m} label={`Theme: ${m}${themeMode === m ? " ✓" : ""}`} variant={themeMode === m ? "primary" : "secondary"} onClick={() => setThemeMode(m)} />
        ))}
      </VStack>
      <HealthPanel />
    </VStack>
  )
}
