import { useCallback, useEffect, useState } from "react"
import { VStack } from "@astryxdesign/core/VStack"
import { HStack } from "@astryxdesign/core/HStack"
import { Heading } from "@astryxdesign/core/Heading"
import { Text } from "@astryxdesign/core/Text"
import { Card } from "@astryxdesign/core/Card"
import { Button } from "@astryxdesign/core/Button"
import { RefreshCw } from "lucide-react"
import { TextInput } from "@astryxdesign/core/TextInput"
import { TextArea } from "@astryxdesign/core/TextArea"
import { NumberInput } from "@astryxdesign/core/NumberInput"
import { Switch } from "@astryxdesign/core/Switch"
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
  const [runs, setRuns] = useState<Awaited<ReturnType<typeof window.api.grokRuns.list>> | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    window.api.grokRuns.list().then((v) => { if (live) setRuns(v) }).catch(() => { if (live) setRuns([]) })
    return () => { live = false }
  }, [])
  const selected = runs?.find((r) => r.id === selectedId) ?? null
  const fmtDuration = (r: NonNullable<typeof runs>[number]) => {
    if (typeof r.latencyMs === "number") return `${(r.latencyMs / 1000).toFixed(1)}s`
    if (r.finishedAt) return `${((r.finishedAt - r.startedAt) / 1000).toFixed(1)}s`
    return "—"
  }
  return (
    <VStack gap={3} padding={6}>
      <Heading level={1}>Runs</Heading>
      <Text type="supporting">Click a run for its full record from the runs store.</Text>
      {runs === null ? <Text>Loading…</Text> : runs.length === 0 ? <Text type="supporting">No runs yet.</Text> :
        runs.slice(0, 20).map((r) => (
          <Card key={r.id} padding={3}>
            <Button label={`${r.status} — ${cleanRunTitle(r.prompt)}`} variant={selectedId === r.id ? "primary" : "secondary"} onClick={() => setSelectedId(selectedId === r.id ? null : r.id)} />
            <Text type="supporting">{r.model ?? ""} · {new Date(r.startedAt).toLocaleString()}</Text>
          </Card>
        ))}
      {selected ? (
        <Card padding={4}>
          <VStack gap={2}>
            <Heading level={2}>Run detail</Heading>
            {routeRow("Status", selected.status)}
            {routeRow("Model", selected.model ?? "—")}
            {routeRow("Started", new Date(selected.startedAt).toLocaleString())}
            {routeRow("Finished", selected.finishedAt ? new Date(selected.finishedAt).toLocaleString() : "—")}
            {routeRow("Duration", fmtDuration(selected))}
            {routeRow("Tokens in / out", `${selected.tokensIn ?? "—"} / ${selected.tokensOut ?? "—"}`)}
            {typeof selected.costUsd === "number" ? routeRow("Cost", `$${selected.costUsd.toFixed(4)}`) : null}
            {routeRow("Workspace", selected.cwd)}
            {selected.grokSessionId ? routeRow("grok session", selected.grokSessionId) : null}
            {selected.threadId ? routeRow("Thread", selected.threadId) : null}
            {typeof selected.advisorCount === "number" ? routeRow("MoA advisors", `${selected.advisorCount} (${selected.advisorFailures ?? 0} failed)`) : null}
            {selected.error ? routeRow("Error", `${selected.errorClass ? `[${selected.errorClass}] ` : ""}${selected.error}`) : null}
            <Heading level={3}>Full prompt</Heading>
            <Text>{selected.prompt}</Text>
            {selected.eventTail?.length ? (
              <>
                <Heading level={3}>Event tail (recovered)</Heading>
                {selected.eventTail.slice(-8).map((e, i) => (
                  <Text key={i} type="supporting">{e.type}{e.phase ? ` · ${e.phase}` : ""}{(e.data ?? e.message) ? ` — ${(e.data ?? e.message)!.slice(0, 160)}` : ""}</Text>
                ))}
              </>
            ) : null}
          </VStack>
        </Card>
      ) : null}
    </VStack>
  )
}

export function SkillsPanel() {
  const skills = useList(() => window.api.skills.list())
  if (skills === null) return <Text>Loading…</Text>
  if (skills.length === 0) return <Text type="supporting">No skills found.</Text>
  return (
    <VStack gap={3}>
      {skills.map((sk) => (
        <Card key={sk.path} padding={3}>
          <Text weight="semibold">{sk.name}</Text>{" "}
          <Text type="supporting">{sk.scope} · {sk.description}</Text>
        </Card>
      ))}
    </VStack>
  )
}

type ExtTab = "skills" | "mcp" | "hooks" | "plugins" | "personas" | "workflows"
const EXT_TABS: { id: ExtTab; label: string }[] = [
  { id: "skills", label: "Skills" },
  { id: "mcp", label: "MCP servers" },
  { id: "hooks", label: "Hooks" },
  { id: "plugins", label: "Plugins" },
  { id: "personas", label: "Personas & agents" },
  { id: "workflows", label: "Workflows" },
]

/**
 * Extensions hub (Phase 4, item 2). One section, tabbed. Every tab is
 * READ-ONLY: MCP/plugin rows come from `grok-local mcp list` /
 * `plugin list`, hooks from `inspect --json`, personas/agents from the
 * bundled listings under ~/.grok-local/bundled — all via the parity
 * IPC in main. There are no enable/disable or install actions because
 * the CLI surfaces used here are list-only; management stays in the
 * TUI / CLI, and the copy says so.
 */
export function ExtensionsPanel() {
  const [tab, setTab] = useState<ExtTab>("skills")
  const [ext, setExt] = useState<Awaited<ReturnType<typeof window.api.parity.extensions>> | null>(null)
  const workflows = useList(() => window.api.backend.workflows())

  useEffect(() => {
    if (tab === "skills" || tab === "workflows" || ext !== null) return
    let live = true
    window.api.parity.extensions().then((v) => { if (live) setExt(v) }).catch(() => { if (live) setExt({ mcp: [], plugins: [], hooks: [], bundled: [], errors: { mcp: "extensions probe failed" } }) })
    return () => { live = false }
  }, [tab, ext])

  const personas = ext?.bundled.filter((b) => b.kind !== "workflow") ?? []
  const bundledWorkflows = ext?.bundled.filter((b) => b.kind === "workflow") ?? []

  return (
    <VStack gap={4} padding={6}>
      <Heading level={1}>Extensions</Heading>
      <HStack gap={1} role="tablist" aria-label="Extensions">
        {EXT_TABS.map((t) => (
          <Button key={t.id} label={t.label} variant={tab === t.id ? "primary" : "secondary"} aria-pressed={tab === t.id} onClick={() => setTab(t.id)} />
        ))}
      </HStack>
      {tab === "skills" ? <SkillsPanel /> : null}
      {tab === "mcp" ? (
        <VStack gap={3}>
          <Text type="supporting">From `grok-local mcp list` (read-only). Enable/disable and auth are managed in the TUI (`/mcps`) or config — no write actions here.</Text>
          {ext === null ? <Text>Loading…</Text> : ext.errors.mcp ? <Text>Probe failed — {ext.errors.mcp}</Text> : ext.mcp.length === 0 ? <Text type="supporting">No MCP servers listed.</Text> :
            ext.mcp.map((m) => (
              <Card key={m.name} padding={3}>
                <Text weight="semibold">{m.name}</Text>{" "}
                <Text type="supporting">{m.scope ?? "—"} · {m.target}</Text>
              </Card>
            ))}
        </VStack>
      ) : null}
      {tab === "hooks" ? (
        <VStack gap={3}>
          <Text type="supporting">From `grok-local inspect --json` (read-only, deduplicated by event + target).</Text>
          {ext === null ? <Text>Loading…</Text> : ext.errors.hooks ? <Text>Probe failed — {ext.errors.hooks}</Text> : ext.hooks.length === 0 ? <Text type="supporting">No hooks reported.</Text> :
            ext.hooks.map((h, i) => (
              <Card key={`${h.event}-${h.target}-${i}`} padding={3}>
                <Text weight="semibold">{h.event}</Text>{" "}
                <Text type="supporting">{h.hookType} · {h.status} · {h.target}</Text>
              </Card>
            ))}
        </VStack>
      ) : null}
      {tab === "plugins" ? (
        <VStack gap={3}>
          <Text type="supporting">From `grok-local plugin list` (read-only). Install/remove stays in the CLI.</Text>
          {ext === null ? <Text>Loading…</Text> : ext.errors.plugins ? <Text>Probe failed — {ext.errors.plugins}</Text> : ext.plugins.length === 0 ? <Text type="supporting">No plugins listed.</Text> :
            ext.plugins.map((pl) => (
              <Card key={pl.id} padding={3}>
                <Text weight="semibold">{pl.name}</Text>{" "}
                <Text type="supporting">{pl.id} · {pl.source}</Text>
              </Card>
            ))}
        </VStack>
      ) : null}
      {tab === "personas" ? (
        <VStack gap={3}>
          <Text type="supporting">Bundled agents, personas and roles shipped with grok-local (~/.grok-local/bundled). Read-only listing of what the TUI offers; custom personas are managed in the TUI.</Text>
          {ext === null ? <Text>Loading…</Text> : personas.length === 0 ? <Text type="supporting">No bundled personas found.</Text> :
            personas.map((b) => (
              <Card key={`${b.kind}-${b.name}`} padding={3}>
                <Text weight="semibold">{b.name}</Text>{" "}
                <Text type="supporting">{b.kind}</Text>
              </Card>
            ))}
        </VStack>
      ) : null}
      {tab === "workflows" ? (
        <VStack gap={3}>
          <Text type="supporting">Discovered .rhai workflows (project + user) via the existing workflows IPC, plus the workflows bundled with grok-local. Launching stays a composer action (`/workflow &lt;name&gt;`).</Text>
          {workflows === null ? <Text>Loading…</Text> : workflows.length === 0 && bundledWorkflows.length === 0 ? <Text type="supporting">No workflows found.</Text> : (
            <>
              {workflows?.map((w) => (
                <Card key={w.path} padding={3}>
                  <Text weight="semibold">{w.name}</Text>{" "}
                  <Text type="supporting">{w.scope} · {w.description}</Text>
                </Card>
              ))}
              {bundledWorkflows.map((b) => (
                <Card key={`bundled-${b.name}`} padding={3}>
                  <Text weight="semibold">{b.name}</Text>{" "}
                  <Text type="supporting">bundled</Text>
                </Card>
              ))}
            </>
          )}
        </VStack>
      ) : null}
    </VStack>
  )
}

type ScheduleTask = Awaited<ReturnType<typeof window.api.schedules.list>>[number]

/** Epoch ms -> the `datetime-local` string the edit form binds to (local time). */
function toLocalInputValue(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function ScheduledPanel() {
  const [tasks, setTasks] = useState<ScheduleTask[] | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [prompt, setPrompt] = useState("")
  const [cwd, setCwd] = useState("")
  const [model, setModel] = useState("")
  const [when, setWhen] = useState("")
  const [repeatMinutes, setRepeatMinutes] = useState(0)
  const [enabled, setEnabled] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    try { setTasks(await window.api.schedules.list()) } catch { setTasks([]) }
  }, [])
  useEffect(() => {
    void reload()
    const off = window.api.schedules.onEvent(() => { void reload() })
    return off
  }, [reload])
  const toggle = async (id: string, nextEnabled: boolean) => {
    try {
      await window.api.schedules.toggle(id, nextEnabled)
      await reload()
    } catch (e) {
      notify({ kind: "error", title: "Toggle failed", body: e instanceof Error ? e.message : String(e) })
    }
  }
  const startEdit = (t: ScheduleTask) => {
    setEditingId(t.id)
    setName(t.name)
    setPrompt(t.prompt)
    setCwd(t.cwd)
    setModel(t.model ?? "")
    setWhen(toLocalInputValue(t.runAt))
    setRepeatMinutes(t.repeatMinutes ?? 0)
    setEnabled(t.enabled)
    setError(null)
  }
  const canSave = Boolean(name.trim() && prompt.trim() && cwd.trim() && when)
  const saveEdit = async () => {
    if (!editingId || !canSave) return
    const runAt = new Date(when).getTime()
    if (!Number.isFinite(runAt)) { setError("A valid run time is required"); return }
    try {
      await window.api.schedules.update(editingId, { name, prompt, cwd, model, runAt, repeatMinutes, enabled })
      setEditingId(null)
      setError(null)
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  return (
    <VStack gap={3} padding={6}>
      <Heading level={1}>Scheduled</Heading>
      <Text type="supporting">Enable/disable, run-now state and edits all go through the schedules IPC. Editing patches the stored schedule in place — its id and run history are kept.</Text>
      {tasks === null ? <Text>Loading…</Text> : tasks.length === 0 ? <Text type="supporting">No scheduled tasks.</Text> :
        tasks.map((t) => (
          <Card key={t.id} padding={3}>
            {editingId === t.id ? (
              <VStack gap={2}>
                <Heading level={2}>Edit schedule</Heading>
                <TextInput label="Name" value={name} onChange={setName} />
                <TextArea label="Prompt" value={prompt} onChange={setPrompt} />
                <TextInput label="Workspace" value={cwd} onChange={setCwd} />
                <TextInput label="Model (blank = default)" value={model} onChange={setModel} />
                <Text type="supporting">When</Text>
                <input className="composer-input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                <NumberInput label="Repeat minutes (0 = once)" value={repeatMinutes} onChange={setRepeatMinutes} />
                <Switch label="Enabled" value={enabled} onChange={setEnabled} />
                {error ? <Text type="supporting">{error}</Text> : null}
                <HStack gap={2}>
                  <Button label="Save changes" variant="primary" isDisabled={!canSave} onClick={() => void saveEdit()} />
                  <Button label="Cancel" variant="secondary" onClick={() => { setEditingId(null); setError(null) }} />
                </HStack>
              </VStack>
            ) : (
              <HStack gap={2} align="center">
                <Text weight="semibold">{t.name}</Text>
                <Text type="supporting">{t.enabled ? "enabled" : "disabled"} · next {new Date(t.nextRunAt).toLocaleString()}{t.running ? " · running" : ""}{t.lastStatus ? ` · last ${t.lastStatus}` : ""}</Text>
                <Button label="Edit" variant="secondary" onClick={() => startEdit(t)} />
                <Button label={t.enabled ? "Disable" : "Enable"} variant="secondary" onClick={() => void toggle(t.id, !t.enabled)} />
              </HStack>
            )}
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
  const [backend, setBackend] = useState<Awaited<ReturnType<typeof window.api.backend.status>> | null>(null)
  const [update, setUpdate] = useState<Awaited<ReturnType<typeof window.api.backend.checkUpdate>> | null>(null)
  const [providers, setProviders] = useState<Awaited<ReturnType<typeof window.api.providerSecrets.list>> | null>(null)
  const [studio, setStudio] = useState<Awaited<ReturnType<typeof window.api.localStudio.status>> | null>(null)
  const [appVersion, setAppVersion] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    window.api.backend.status().then((v) => { if (live) setBackend(v) }).catch(() => {})
    window.api.backend.checkUpdate().then((v) => { if (live) setUpdate(v) }).catch(() => {})
    window.api.providerSecrets.list().then((v) => { if (live) setProviders(v) }).catch(() => { if (live) setProviders([]) })
    window.api.localStudio.status().then((v) => { if (live) setStudio(v) }).catch(() => {})
    window.api.app.getVersion().then((v) => { if (live) setAppVersion(v) }).catch(() => {})
    return () => { live = false }
  }, [])

  const kv = (label: string, value: string) => (
    <HStack key={label} gap={2}>
      <Text weight="semibold">{label}</Text>
      <Text>{value}</Text>
    </HStack>
  )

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
      <VStack gap={2}>
        <Heading level={2}>grok-local CLI</Heading>
        {backend === null ? <Text>Probing\u2026</Text> : (
          <>
            {kv("Binary", backend.command)}
            {kv("Version", backend.version ?? "\u2014")}
            {kv("Available", backend.available ? "yes" : `no \u2014 ${backend.error ?? ""}`)}
          </>
        )}
        {update ? kv("Fork update", update.updateAvailable ? `${update.currentVersion} \u2192 ${update.latestVersion} available` : `up to date (${update.currentVersion})`) : null}
        <Text type="supporting">Display only. The binary is resolved grok-local-first (GROK_LOCAL_PATH, then ~/.local/bin, then PATH); changing the override stays a classic-view / environment action in this phase. The fork updater is grok-local update --check \u2014 never the upstream xAI installer.</Text>
      </VStack>
      <VStack gap={2}>
        <Heading level={2}>Providers & endpoints (read-only)</Heading>
        {providers === null ? <Text>Loading\u2026</Text> : providers.length === 0 ? <Text type="supporting">No providers configured.</Text> :
          providers.map((pr) => (
            <Card key={pr.id} padding={3}>
              <Text weight="semibold">{pr.label}</Text>{" "}
              <Text type="supporting">{pr.baseUrl}{pr.modelId ? ` \u00b7 ${pr.modelId}` : ""} \u00b7 key {pr.configured ? "saved" : "not saved"}</Text>
            </Card>
          ))}
        <Text type="supporting">Endpoints and model ids only \u2014 secret values are never returned to the renderer (the list IPC carries a configured boolean, not the key). Entering or replacing a key stays in the classic view; no new secret handling was added.</Text>
        {studio ? kv("LM Studio", `${studio.lmStudio.baseUrl} \u00b7 ${studio.lmStudio.loaded} loaded / ${studio.lmStudio.total} models`) : null}
      </VStack>
      <VStack gap={2}>
        <Heading level={2}>App</Heading>
        {kv("Desktop version", appVersion ?? "\u2014")}
      </VStack>
      <HealthPanel />
      <VStack gap={2}>
        <Heading level={2}>Still in the classic view</Heading>
        <Text type="supporting">
          These settings have no safe read/write path in the React shell yet and remain in the classic (Solid) UI \u2014 listed
          honestly rather than half-migrated: Telegram connect + token entry and chat approvals; provider key entry;
          run defaults (transport, permission mode, allow/deny/tool lists); MoA presets; schedule creation;
          memory paths and embedding choice; host-control scripts. Nothing here is duplicated \u2014 one home per setting.
        </Text>
      </VStack>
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

/**
 * Memory panel (Phase 4, item 3). Two distinct stores, labelled as such:
 *  (a) grok-local's own memory files under ~/.grok-local/memory — shown
 *      as metadata + MEMORY.md section headings ONLY (contents are the
 *      user's private memory; the main listing never reads bodies).
 *  (b) the desktop's DuckBot long-term memory, via the existing
 *      memory:status / memory:health IPC (enabled? available? stats).
 * Read-only: `grok-local memory clear` stays a CLI-confirmed action and
 * is deliberately not offered here.
 */
export function MemoryPanel() {
  const [grokMem, setGrokMem] = useState<Awaited<ReturnType<typeof window.api.parity.grokMemory>> | null>(null)
  const [duck, setDuck] = useState<Awaited<ReturnType<typeof window.api.memory.health>> | null>(null)
  const [duckError, setDuckError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    window.api.parity.grokMemory().then(setGrokMem).catch(() => setGrokMem({ files: [], headings: [], memoryV2Entries: 0 }))
    try { setDuck(await window.api.memory.health()); setDuckError(null) } catch (e) { setDuckError(e instanceof Error ? e.message : String(e)) }
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  return (
    <VStack gap={4} padding={6}>
      <HStack gap={3} align="center">
        <Heading level={1}>Memory</Heading>
        <Button label="Refresh" icon={<RefreshCw size={14} />} onClick={() => void refresh()} />
      </HStack>
      <Card padding={4}>
        <VStack gap={2}>
          <Heading level={2}>grok-local memory (~/.grok-local/memory)</Heading>
          {grokMem === null ? <Text>Loading…</Text> : grokMem.files.length === 0 ? <Text type="supporting">No memory files found.</Text> : (
            <>
              {grokMem.files.map((f) => (
                <HStack key={f.name} gap={2}>
                  <Text weight="semibold">{f.name}</Text>
                  <Text type="supporting">{f.size} bytes · {new Date(f.updatedAt).toLocaleString()}</Text>
                </HStack>
              ))}
              {grokMem.headings.length ? <Text type="supporting">MEMORY.md sections: {grokMem.headings.join(" · ")}</Text> : null}
              <Text type="supporting">memory-v2 entries on disk: {grokMem.memoryV2Entries}. File bodies are never read by this panel. Clearing memory stays a CLI-confirmed action (`grok-local memory clear`) — not offered here.</Text>
            </>
          )}
        </VStack>
      </Card>
      <Card padding={4}>
        <VStack gap={2}>
          <Heading level={2}>Desktop long-term memory (DuckBot RAG)</Heading>
          {duckError ? <Text>Health probe failed — {duckError}</Text> : duck === null ? <Text>Probing…</Text> : (
            <>
              {routeRow("Enabled", duck.enabled ? "yes" : "no")}
              {routeRow("Available", duck.available ? "yes" : "no")}
              {routeRow("Embeddings", `${duck.embeddingProvider}${duck.embeddingModel ? ` · ${duck.embeddingModel}` : ""}`)}
              {duck.repository ? routeRow("Repository", duck.repository) : null}
              {duck.stats ? routeRow("Chunks / entities", `${duck.stats.vector_chunks ?? "—"} / ${duck.stats.graph_entities ?? "—"}`) : null}
              {duck.error ? routeRow("Error", duck.error) : null}
              <Text type="supporting">This is the desktop app's own recall store, separate from grok-local's memory files above. Status only — no browse/edit here.</Text>
            </>
          )}
        </VStack>
      </Card>
    </VStack>
  )
}

/**
 * Plans panel (Phase 4, item 3). Read-only listing of agentflow plans
 * (~/.grok-local/agentflow/plans/<id>/PLAN.md) via parity IPC: title
 * (first heading) + modified date. Per-session plan.md files are read
 * through the existing backend:session-plan IPC in the Agents context
 * inspector, which needs a cwd + session id — this panel does not fake
 * a merged view.
 */
export function PlansPanel() {
  const plans = useList(() => window.api.parity.plans())
  return (
    <VStack gap={3} padding={6}>
      <Heading level={1}>Plans</Heading>
      <Text type="supporting">Agentflow plans from ~/.grok-local/agentflow/plans (read-only). Per-session plans appear in the Agents context inspector for the active session.</Text>
      {plans === null ? <Text>Loading…</Text> : plans.length === 0 ? <Text type="supporting">No agentflow plans found.</Text> :
        plans.map((pl) => (
          <Card key={pl.id} padding={3}>
            <Text weight="semibold">{pl.title}</Text>{" "}
            <Text type="supporting">{new Date(pl.updatedAt).toLocaleString()}</Text>
          </Card>
        ))}
    </VStack>
  )
}

/**
 * Browser section (Phase 4, item 5) — HONEST SURFACE, not a rebuild.
 * The full Browser Agent (live view, click/type, screenshots) lives in
 * the Solid renderer's BrowserAgentTab and its protocol is untouched.
 * The React section shows real status from the existing browser IPC
 * (browserAgent.status + host-controls browser status) in Astryx
 * components, and says plainly where the working surface is.
 */
export function BrowserPanel() {
  const [agent, setAgent] = useState<Awaited<ReturnType<typeof window.api.browserAgent.status>> | null>(null)
  const [host, setHost] = useState<Awaited<ReturnType<typeof window.api.hostControls.browserStatus>> | null>(null)
  const refresh = useCallback(async () => {
    try { setAgent(await window.api.browserAgent.status()) } catch { setAgent(null) }
    try { setHost(await window.api.hostControls.browserStatus()) } catch { setHost(null) }
  }, [])
  useEffect(() => { void refresh() }, [refresh])
  return (
    <VStack gap={4} padding={6}>
      <HStack gap={3} align="center">
        <Heading level={1}>Browser</Heading>
        <Button label="Refresh" icon={<RefreshCw size={14} />} onClick={() => void refresh()} />
      </HStack>
      <Card padding={4} variant={agent?.running ? "green" : undefined}>
        <VStack gap={2}>
          <Heading level={2}>Browser Agent session</Heading>
          {agent === null ? <Text>Probing…</Text> : (
            <>
              {routeRow("Running", agent.running ? "yes" : "no")}
              {agent.url ? routeRow("URL", agent.url) : null}
              {agent.title ? routeRow("Page title", agent.title) : null}
            </>
          )}
          {host ? routeRow("Host browser control", `${host.backend} — ${host.ok ? "ok" : host.error ?? "unavailable"}`) : null}
        </VStack>
      </Card>
      <Card padding={4}>
        <VStack gap={2}>
          <Heading level={2}>Where the full Browser Agent lives</Heading>
          <Text>
            The interactive Browser Agent — page view, click/type, screenshots — is a Solid-renderer surface
            (views/BrowserAgentTab) and has NOT been rebuilt in React in this phase; rebuilding it was out of
            scope and faking it would be worse. To use it, run the app in its default (classic) UI — the React
            shell is opt-in via GROK_DESKTOP_UI=react. This panel is the React shell's honest status surface
            for the same backend, styled with the shell's Astryx theme.
          </Text>
        </VStack>
      </Card>
    </VStack>
  )
}

/**
 * Agent (Telegram) section (Phase 4, item 6) — the old combined Agent
 * settings split into three honest cards, all fed by existing IPC:
 *  - Remote Agent: telegram:status (connection, bot identity, polling).
 *    hasToken is a boolean in the payload; the token itself is never
 *    exposed to the renderer and never displayed.
 *  - Automation: the agent-option fields the same status payload
 *    carries (auto-approve, mention gating, reactions, notifications).
 *  - Memory: memory:status for the long-term memory the remote agent
 *    recalls from (full detail lives in the Memory section).
 * Controls that need write IPC beyond status (connect/disconnect,
 * chat approvals) stay in the classic UI for now; the cards say so.
 */
export function TelegramPanel() {
  const [tg, setTg] = useState<Awaited<ReturnType<typeof window.api.telegram.status>> | null>(null)
  const [mem, setMem] = useState<Awaited<ReturnType<typeof window.api.memory.status>> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const refresh = useCallback(async () => {
    try { setTg(await window.api.telegram.status()); setError(null) } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    try { setMem(await window.api.memory.status()) } catch { setMem(null) }
  }, [])
  useEffect(() => {
    void refresh()
    const off = window.api.telegram.onChange(() => { void refresh() })
    return off
  }, [refresh])
  const yn = (v: boolean | undefined) => (v === undefined ? "—" : v ? "yes" : "no")
  return (
    <VStack gap={4} padding={6}>
      <HStack gap={3} align="center">
        <Heading level={1}>Agent — Telegram</Heading>
        <Button label="Refresh" icon={<RefreshCw size={14} />} onClick={() => void refresh()} />
      </HStack>
      {error ? <Text>Status probe failed — {error}</Text> : null}
      <Card padding={4} variant={tg?.connected ? "green" : undefined}>
        <VStack gap={2}>
          <Heading level={2}>Remote Agent</Heading>
          {tg === null && !error ? <Text>Probing…</Text> : tg ? (
            <>
              {routeRow("Connected", yn(tg.connected))}
              {routeRow("Token saved", yn(tg.hasToken))}
              {routeRow("Polling", yn(tg.polling))}
              {tg.username ? routeRow("Bot", `@${tg.username}${tg.firstName ? ` (${tg.firstName})` : ""}`) : null}
              {tg.lastPollAt ? routeRow("Last poll", new Date(tg.lastPollAt).toLocaleString()) : null}
              {tg.lastError ?? tg.error ? routeRow("Last error", (tg.lastError ?? tg.error)!) : null}
              {routeRow("Webhook cleared", yn(tg.webhookCleared))}
              {routeRow("Command menu", yn(tg.commandMenuOk))}
            </>
          ) : null}
          <Text type="supporting">Connect/disconnect and token entry stay in the classic UI's Agent tab (the token is a secret and this read-only split does not handle it).</Text>
        </VStack>
      </Card>
      <Card padding={4}>
        <VStack gap={2}>
          <Heading level={2}>Automation</Heading>
          {tg ? (
            <>
              {routeRow("Allowed chats", String(tg.allowedCount ?? "—"))}
              {routeRow("Pending chats", String(tg.pendingCount ?? "—"))}
              {routeRow("Auto-approve first chat", yn(tg.autoApproveFirst))}
              {routeRow("Require mention in groups", yn(tg.requireMention))}
              {routeRow("Reactions", yn(tg.reactions))}
              {routeRow("Notifications", tg.notifications ?? "—")}
              {routeRow("Status indicator", yn(tg.statusIndicator))}
              {typeof tg.coolOffMs === "number" ? routeRow("Cool-off", `${tg.coolOffMs} ms`) : null}
              {routeRow("Home chat set", tg.homeChatId ? "yes" : "no")}
            </>
          ) : <Text>Probing…</Text>}
          <Text type="supporting">Chat approvals and option toggles use existing telegram IPC in the classic UI; this card is the status split, not a second settings surface (no duplication).</Text>
        </VStack>
      </Card>
      <Card padding={4}>
        <VStack gap={2}>
          <Heading level={2}>Memory</Heading>
          {mem ? (
            <>
              {routeRow("Long-term memory enabled", yn(mem.enabled))}
              {routeRow("Available", yn(mem.available))}
              {routeRow("Embeddings", `${mem.embeddingProvider}${mem.embeddingModel ? ` · ${mem.embeddingModel}` : ""}`)}
              {mem.error ? routeRow("Error", mem.error) : null}
            </>
          ) : <Text>Probing…</Text>}
          <Text type="supporting">The remote agent recalls from the desktop's long-term memory. Full memory status lives in the Memory section.</Text>
        </VStack>
      </Card>
    </VStack>
  )
}
