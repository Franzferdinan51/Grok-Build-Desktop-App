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
import { formatSeen, rendererTokenAfterSubmit, telegramPhaseLabel } from "./telegram"
import { SECTIONS } from "./sections"
import { notify, useShell, type SectionId, type ThemeMode } from "./store"
import {
  draftsFromProviders, isCustomProviderId, moaReferenceSlot, moaStoreWrites,
  MOA_CANDIDATE_COUNTS, MOA_EFFORTS, MOA_STORE_KEYS, normalizeMoaSettings,
  providerSettingsPayload, secretDraftsAfterSubmit, secretSavePayload,
  validateCustomProvider, validateProviderSettings, type MoaSettings,
} from "./provider-moa-settings"
export { BrowserPanel } from "./BrowserPanel"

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
  const [endpointDrafts, setEndpointDrafts] = useState<Record<string, string>>({})
  const [modelDrafts, setModelDrafts] = useState<Record<string, string>>({})
  const [secretDrafts, setSecretDrafts] = useState<Record<string, string>>({})
  const [providerErrors, setProviderErrors] = useState<Record<string, string>>({})
  const [customName, setCustomName] = useState("")
  const [customURL, setCustomURL] = useState("")
  const [customModel, setCustomModel] = useState("")
  const [customError, setCustomError] = useState<string | null>(null)
  const [moa, setMoa] = useState<MoaSettings | null>(null)
  const [moaError, setMoaError] = useState<string | null>(null)
  const [catalogModels, setCatalogModels] = useState<string[]>([])

  const reloadProviders = useCallback(async () => {
    const list = await window.api.providerSecrets.list()
    setProviders(list)
    const drafts = draftsFromProviders(list)
    setEndpointDrafts(drafts.endpointDrafts)
    setModelDrafts(drafts.modelDrafts)
    return list
  }, [])

  useEffect(() => {
    let live = true
    window.api.backend.status().then((v) => { if (live) setBackend(v) }).catch(() => {})
    window.api.backend.checkUpdate().then((v) => { if (live) setUpdate(v) }).catch(() => {})
    reloadProviders().catch(() => { if (live) setProviders([]) })
    window.api.localStudio.status().then((v) => { if (live) setStudio(v) }).catch(() => {})
    window.api.app.getVersion().then((v) => { if (live) setAppVersion(v) }).catch(() => {})
    void (async () => {
      try {
        const catalog = await window.api.backend.models()
        if (!live) return
        setCatalogModels(catalog.models)
        const get = <T,>(key: string) => window.api.store.get<T>(key).catch(() => undefined)
        const raw = {
          enabled: await get<boolean>(MOA_STORE_KEYS.enabled),
          candidates: await get<number>(MOA_STORE_KEYS.candidates),
          referenceModels: await get<string[]>(MOA_STORE_KEYS.referenceModels),
          aggregatorModel: await get<string>(MOA_STORE_KEYS.aggregatorModel),
          referenceEffort: await get<string>(MOA_STORE_KEYS.referenceEffort),
          aggregatorEffort: await get<string>(MOA_STORE_KEYS.aggregatorEffort),
          referenceTokenBudget: await get<number>(MOA_STORE_KEYS.referenceTokenBudget),
        }
        if (live) setMoa(normalizeMoaSettings(raw, catalog.defaultModel || catalog.models[0] || ""))
      } catch { if (live) setMoa(normalizeMoaSettings({})) }
    })()
    return () => { live = false }
  }, [reloadProviders])

  const providerFail = (id: string, e: unknown) =>
    setProviderErrors((old) => ({ ...old, [id]: e instanceof Error ? e.message : String(e) }))

  const saveSecret = async (id: string) => {
    const payload = secretSavePayload(secretDrafts, id)
    if (!payload) return
    try {
      await window.api.providerSecrets.save(payload.id, payload.value)
      // The draft is cleared only after main accepted the secret, so the
      // value never lingers in renderer state (Telegram-token discipline).
      setSecretDrafts((old) => secretDraftsAfterSubmit(old, id))
      setProviderErrors((old) => ({ ...old, [id]: "" }))
      await reloadProviders()
    } catch (e) { providerFail(id, e) }
  }

  const saveProviderSettings = async (id: string) => {
    const payload = providerSettingsPayload(endpointDrafts, modelDrafts, id)
    const invalid = validateProviderSettings(payload.baseUrl, payload.modelId)
    if (invalid) { setProviderErrors((old) => ({ ...old, [id]: invalid })); return }
    try {
      await window.api.providerSecrets.saveSettings(payload.id, payload.baseUrl, payload.modelId)
      setProviderErrors((old) => ({ ...old, [id]: "" }))
      await reloadProviders()
    } catch (e) { providerFail(id, e) }
  }

  const removeSecret = async (id: string) => {
    try {
      await window.api.providerSecrets.remove(id)
      setProviderErrors((old) => ({ ...old, [id]: "" }))
      await reloadProviders()
    } catch (e) { providerFail(id, e) }
  }

  const removeProvider = async (id: string) => {
    try {
      await window.api.providers.remove(id)
      setProviderErrors((old) => ({ ...old, [id]: "" }))
      await reloadProviders()
    } catch (e) { providerFail(id, e) }
  }

  const addProvider = async () => {
    const check = validateCustomProvider({ label: customName, baseUrl: customURL, modelId: customModel })
    if (!check.ok) { setCustomError(check.error); return }
    try {
      await window.api.providers.add(check.payload.label, check.payload.baseUrl, check.payload.modelId)
      setCustomName(""); setCustomURL(""); setCustomModel(""); setCustomError(null)
      await reloadProviders()
    } catch (e) { setCustomError(e instanceof Error ? e.message : String(e)) }
  }

  const saveMoa = async (next: MoaSettings) => {
    setMoa(next)
    try {
      await Promise.all(moaStoreWrites(next).map(([key, value]) => window.api.store.set(key, value)))
      setMoaError(null)
    } catch (e) { setMoaError(e instanceof Error ? e.message : String(e)) }
  }

  const modelChoices = Array.from(new Set([
    ...catalogModels,
    ...(providers ?? []).map((p) => p.modelId).filter(Boolean),
    ...(moa ? [moa.aggregatorModel, ...moa.referenceModels] : []),
  ].filter(Boolean)))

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
        <Heading level={2}>Providers & API keys</Heading>
        <Text type="supporting">Same surface as the classic Accounts tab, on the same IPC. Secret values are never returned to the renderer — the list carries a configured boolean, not the key — and a saved key is stored by the main process with OS credential encryption. The password field is transient state and is cleared as soon as a save succeeds.</Text>
        {providers === null ? <Text>Loading…</Text> : providers.length === 0 ? <Text type="supporting">No providers configured.</Text> :
          providers.map((pr) => (
            <Card key={pr.id} padding={3}>
              <VStack gap={2}>
                <HStack gap={2} align="center">
                  <Text weight="semibold">{pr.label}</Text>
                  <Text type="supporting">{pr.envKey} · key {pr.configured ? "saved" : "not saved"}</Text>
                </HStack>
                <TextInput label="Base URL" value={endpointDrafts[pr.id] ?? ""} onChange={(v) => setEndpointDrafts((old) => ({ ...old, [pr.id]: v }))} />
                <TextInput label="Model ID" value={modelDrafts[pr.id] ?? ""} onChange={(v) => setModelDrafts((old) => ({ ...old, [pr.id]: v }))} />
                <HStack gap={2}>
                  <Button label="Save endpoint" variant="secondary" onClick={() => void saveProviderSettings(pr.id)} />
                </HStack>
                <TextInput type="password" label={pr.configured ? "Replace API key" : "API key"} value={secretDrafts[pr.id] ?? ""} onChange={(v) => setSecretDrafts((old) => ({ ...old, [pr.id]: v }))} />
                <HStack gap={2}>
                  <Button label="Save key" variant="primary" isDisabled={!secretDrafts[pr.id]?.trim()} onClick={() => void saveSecret(pr.id)} />
                  {pr.configured ? <Button label="Remove key" variant="secondary" onClick={() => void removeSecret(pr.id)} /> : null}
                  {isCustomProviderId(pr.id) ? <Button label="Delete provider" variant="secondary" onClick={() => void removeProvider(pr.id)} /> : null}
                </HStack>
                {providerErrors[pr.id] ? <Text type="supporting">{providerErrors[pr.id]}</Text> : null}
              </VStack>
            </Card>
          ))}
        {studio ? kv("LM Studio", `${studio.lmStudio.baseUrl} · ${studio.lmStudio.loaded} loaded / ${studio.lmStudio.total} models`) : null}
        <Card padding={3}>
          <VStack gap={2}>
            <Heading level={3}>Add another OpenAI-compatible provider</Heading>
            <TextInput label="Name" value={customName} onChange={setCustomName} />
            <TextInput label="Base URL" value={customURL} onChange={setCustomURL} />
            <TextInput label="Model ID" value={customModel} onChange={setCustomModel} />
            {customError ? <Text type="supporting">{customError}</Text> : null}
            <HStack gap={2}>
              <Button label="Add provider" variant="primary" isDisabled={!customName.trim() || !customModel.trim()} onClick={() => void addProvider()} />
            </HStack>
          </VStack>
        </Card>
      </VStack>
      <VStack gap={2}>
        <Heading level={2}>Mixture of Agents</Heading>
        <Text type="supporting">Parallel advisors with one tool-enabled acting aggregator — the classic Advanced-tab form, persisted to the same moa.* store keys both shells read at run time. Advisors remain private and read-only.</Text>
        {moa === null ? <Text>Loading…</Text> : (
          <Card padding={3}>
            <VStack gap={2}>
              <Switch label="Enable Mixture of Agents" value={moa.enabled} onChange={(v) => void saveMoa({ ...moa, enabled: v })} />
              <Text type="supporting">Reference agents</Text>
              <select className="composer-select" aria-label="Reference agents" value={moa.candidates} disabled={!moa.enabled} onChange={(e) => void saveMoa({ ...moa, candidates: Number(e.target.value) })}>
                {MOA_CANDIDATE_COUNTS.map((count) => <option key={count} value={count}>{count}</option>)}
              </select>
              {Array.from({ length: moa.candidates }, (_, i) => (
                <HStack key={i} gap={2} align="center">
                  <Text type="supporting">{`Reference ${i + 1}`}</Text>
                  <select className="composer-select" aria-label={`Reference ${i + 1}`} value={moa.referenceModels[i] ?? ""} disabled={!moa.enabled} onChange={(e) => void saveMoa({ ...moa, referenceModels: moaReferenceSlot(moa, i, e.target.value) })}>
                    <option value="">Grok Build default</option>
                    {modelChoices.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </HStack>
              ))}
              <HStack gap={2} align="center">
                <Text type="supporting">Aggregator · acting model</Text>
                <select className="composer-select" aria-label="Aggregator model" value={moa.aggregatorModel} disabled={!moa.enabled} onChange={(e) => void saveMoa({ ...moa, aggregatorModel: e.target.value })}>
                  <option value="">Grok Build default</option>
                  {modelChoices.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </HStack>
              <HStack gap={2} align="center">
                <Text type="supporting">Reference effort</Text>
                <select className="composer-select" aria-label="Reference effort" value={moa.referenceEffort} disabled={!moa.enabled} onChange={(e) => void saveMoa({ ...moa, referenceEffort: e.target.value as MoaSettings["referenceEffort"] })}>
                  {MOA_EFFORTS.map((effort) => <option key={effort} value={effort}>{effort}</option>)}
                </select>
                <Text type="supporting">Aggregator effort</Text>
                <select className="composer-select" aria-label="Aggregator effort" value={moa.aggregatorEffort} disabled={!moa.enabled} onChange={(e) => void saveMoa({ ...moa, aggregatorEffort: e.target.value as MoaSettings["aggregatorEffort"] })}>
                  {MOA_EFFORTS.map((effort) => <option key={effort} value={effort}>{effort}</option>)}
                </select>
              </HStack>
              <NumberInput label="Advisor budget (tokens · default 600)" value={moa.referenceTokenBudget} onChange={(v) => void saveMoa({ ...moa, referenceTokenBudget: v })} />
              {moaError ? <Text type="supporting">{moaError}</Text> : null}
            </VStack>
          </Card>
        )}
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
          honestly rather than half-migrated:
          run defaults (transport, permission mode, allow/deny/tool lists); schedule creation;
          memory paths and embedding choice; host-control scripts. Nothing here is duplicated \u2014 one home per setting.
          Provider key entry, provider endpoints, custom providers and the MoA form above are at parity with the classic UI.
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

const THINKING_LEVELS = ["off", "low", "medium", "high", "xhigh", "ultra", "auto"] as const

/**
 * SystemOne / D1 panel (Phase 4, item 1; pin write path Phase 9, item 5).
 * The pins live in ~/.grok-local/config.toml [systemone]. Status comes from
 * systemone:status; the Pins card writes through systemone:set-pins, which
 * only rewrites those two values in the config file — it never calls the
 * shim or a model, and setting model_selection to auto never loads or
 * unloads anything by itself. model_selection stays "pinned" by default;
 * this panel only writes a value when Duckets clicks one.
 */
export function RuntimePanel() {
  const [status, setStatus] = useState<Awaited<ReturnType<typeof window.api.systemone.status>> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pinBusy, setPinBusy] = useState(false)
  const [pinError, setPinError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setStatus(await window.api.systemone.status())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const savePin = useCallback(async (patch: Parameters<typeof window.api.systemone.setPins>[0]) => {
    setPinBusy(true)
    setPinError(null)
    try {
      await window.api.systemone.setPins(patch)
      // Re-fetch so the panel shows the values actually persisted on disk.
      setStatus(await window.api.systemone.status())
    } catch (e) {
      setPinError(e instanceof Error ? e.message : String(e))
      notify({ kind: "error", title: "Pin save failed", body: e instanceof Error ? e.message : String(e) })
    } finally {
      setPinBusy(false)
    }
  }, [])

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
              <Heading level={2}>Pins</Heading>
              {routeRow("model_selection", status.modelSelection)}
              <HStack gap={2}>
                {(["pinned", "auto"] as const).map((mode) => (
                  <Button
                    key={mode}
                    label={mode}
                    variant={status.modelSelection === mode ? "primary" : "secondary"}
                    aria-pressed={status.modelSelection === mode}
                    isDisabled={pinBusy || status.modelSelection === mode}
                    onClick={() => void savePin({ modelSelection: mode })}
                  />
                ))}
              </HStack>
              {routeRow("thinking", status.thinking)}
              <HStack gap={2}>
                {THINKING_LEVELS.map((level) => (
                  <Button
                    key={level}
                    label={level}
                    variant={status.thinking === level ? "primary" : "secondary"}
                    aria-pressed={status.thinking === level}
                    isDisabled={pinBusy || status.thinking === level}
                    onClick={() => void savePin({ thinking: level })}
                  />
                ))}
              </HStack>
              {pinError ? <Text>Pin save failed — {pinError}</Text> : null}
              <Text type="supporting">
                Pinned = the app uses the model you picked. Auto = SystemOne chooses the model per task.
                Thinking: auto lets SystemOne route the reasoning effort per task; any other level pins it.
                Saving writes only these two values in ~/.grok-local/config.toml [systemone] and takes effect on the
                next grok-local run/session — a running session keeps its current pins. It is a config write only:
                switching model_selection to auto never loads or unloads a model by itself.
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
 * Agent (Telegram) section — Phase 9 parity port of the classic
 * Solid renderer's views/TelegramConnectionPanel.tsx (+ App.tsx
 * wiring) to the React shell, on the SAME telegram IPC surface.
 * Write ops ported: connect (token verified via getMe in main,
 * stored only through OS credential encryption; the renderer input
 * is a transient password field, cleared on submit via
 * rendererTokenAfterSubmit, never persisted), reconnect,
 * disconnect (pauses polling, encrypted token kept), forgetToken,
 * approveChat, denyChat, revokeChat, setAutoApproveFirst and
 * setAgentOptions. telegram.send and telegram.setAllowedChats exist
 * in preload but the classic panel does not surface them, so — for
 * parity, not new features — this panel does not either.
 */
export function TelegramPanel() {
  const [tg, setTg] = useState<Awaited<ReturnType<typeof window.api.telegram.status>> | null>(null)
  const [chats, setChats] = useState<Awaited<ReturnType<typeof window.api.telegram.chats>>>({ allowed: [], pending: [] })
  const [mem, setMem] = useState<Awaited<ReturnType<typeof window.api.memory.status>> | null>(null)
  const [token, setToken] = useState("")
  const [notice, setNotice] = useState("")
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async (probe = false) => {
    try {
      setTg(await window.api.telegram.status(probe))
      setChats(await window.api.telegram.chats())
      setError(null)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    try { setMem(await window.api.memory.status()) } catch { setMem(null) }
  }, [])
  useEffect(() => {
    void refresh()
    const off = window.api.telegram.onChange(() => { void refresh() })
    return off
  }, [refresh])

  const yn = (v: boolean | undefined) => (v === undefined ? "—" : v ? "yes" : "no")
  const fail = (e: unknown) => setNotice(e instanceof Error ? e.message : String(e))

  const connect = async () => {
    setNotice("")
    try {
      const status = await window.api.telegram.connect(token)
      setTg(status)
      setToken(rendererTokenAfterSubmit())
      await refresh()
      setNotice(status.connected ? `Connected as @${status.username ?? "bot"}` : status.error ?? "Could not connect")
    } catch (e) {
      setToken(rendererTokenAfterSubmit())
      fail(e)
    }
  }
  const reconnect = async () => {
    setNotice("")
    try {
      const status = await window.api.telegram.reconnect()
      setTg(status)
      await refresh()
      setNotice(status.polling ? "Polling restarted" : status.error || "Reconnect finished")
    } catch (e) { fail(e) }
  }
  const disconnect = async () => {
    try {
      await window.api.telegram.disconnect()
      await refresh()
      setNotice("Polling paused. Encrypted bot token is kept on disk for reconnect.")
    } catch (e) { fail(e) }
  }
  const forget = async () => {
    try {
      await window.api.telegram.forgetToken()
      setToken("")
      setChats({ allowed: [], pending: [] })
      await refresh()
      setNotice("Bot token removed from disk. Paste it again to reconnect.")
    } catch (e) { fail(e) }
  }
  const approve = async (id: string) => { try { await window.api.telegram.approveChat(id); await refresh(); setNotice(`${id} approved`) } catch (e) { fail(e) } }
  const deny = async (id: string) => { try { await window.api.telegram.denyChat(id); await refresh(); setNotice(`${id} denied`) } catch (e) { fail(e) } }
  const revoke = async (id: string) => { try { await window.api.telegram.revokeChat(id); await refresh(); setNotice(`${id} revoked`) } catch (e) { fail(e) } }
  const autoApprove = async (enabled: boolean) => { try { await window.api.telegram.setAutoApproveFirst(enabled); await refresh() } catch (e) { fail(e) } }
  const agentOptions = async (patch: { requireMention?: boolean; reactions?: boolean; notifications?: "important" | "all"; statusIndicator?: boolean }) => {
    try { await window.api.telegram.setAgentOptions(patch); await refresh() } catch (e) { fail(e) }
  }
  const copy = (value: string) => { void navigator.clipboard.writeText(value); setNotice(`Copied ${value}`) }
  const openBot = () => { if (tg?.username) void window.api.app.openExternal(`https://t.me/${tg.username}`) }
  const openBotFather = () => { void window.api.app.openExternal("https://t.me/BotFather") }

  const live = Boolean(tg?.connected && tg?.polling)
  const hasToken = Boolean(tg?.hasToken)
  const phaseVariant = live && !tg?.lastError ? "green" : tg?.error || tg?.lastError ? "red" : undefined

  return (
    <VStack gap={4} padding={6}>
      <HStack gap={3} align="center">
        <Heading level={1}>Agent — Telegram</Heading>
        <Button label="Refresh" icon={<RefreshCw size={14} />} onClick={() => void refresh(tg ? !tg.polling : false)} />
      </HStack>
      {error ? <Text>Status probe failed — {error}</Text> : null}

      <HStack gap={2}>
        <Text weight={hasToken ? "semibold" : "normal"}>1. Bot token{hasToken ? " ✓" : ""}</Text>
        <Text weight={live ? "semibold" : "normal"}>2. Polling{live ? " ✓" : ""}</Text>
        <Text weight={chats.allowed.length ? "semibold" : "normal"}>3. Approve a chat{chats.allowed.length ? " ✓" : ""}</Text>
      </HStack>

      <Card padding={4} variant={phaseVariant}>
        <Text weight="semibold">
          {tg ? telegramPhaseLabel(tg) : "Probing…"}
          {tg?.username ? ` · @${tg.username}` : ""}
          {tg?.firstName ? ` · ${tg.firstName}` : ""}
          {tg?.lastError && live ? ` · ${tg.lastError}` : ""}
        </Text>
      </Card>

      {tg && !hasToken ? (
        <Card padding={4}>
          <VStack gap={3}>
            <Heading level={2}>Pair a dedicated BotFather bot</Heading>
            <Text type="supporting">Create a bot with BotFather, then paste the token here. It is verified with getMe and stored only through OS credential encryption. The renderer forgets it after submit.</Text>
            <HStack gap={2}>
              <Button label="Open BotFather" variant="secondary" onClick={openBotFather} />
            </HStack>
            <label>
              <Text weight="semibold">Bot token</Text>
              <input
                className="browser-input"
                type="password"
                value={token}
                onInput={(event) => setToken(event.currentTarget.value)}
                onKeyDown={(event) => { if (event.key === "Enter" && token.trim()) void connect() }}
                placeholder="123456:ABC…"
                autoComplete="off"
                aria-label="Bot token"
              />
            </label>
            <HStack gap={2}>
              <Button label="Connect bot" variant="primary" isDisabled={!token.trim()} onClick={() => void connect()} />
            </HStack>
          </VStack>
        </Card>
      ) : null}

      {tg && hasToken ? (
        <VStack gap={2}>
          <HStack gap={2}>
            {!tg.polling ? <Button label="Reconnect" variant="primary" isDisabled={(tg.coolOffMs || 0) > 0} onClick={() => void reconnect()} /> : null}
            {tg.username ? <Button label={`Open @${tg.username}`} variant="secondary" onClick={openBot} /> : null}
            {tg.username ? <Button label="Copy bot link" variant="secondary" onClick={() => copy(`https://t.me/${tg.username}`)} /> : null}
            <Button label="Pause polling" variant="secondary" onClick={() => void disconnect()} />
            <Button label="Remove token" variant="secondary" onClick={() => void forget()} />
          </HStack>
          {!tg.polling ? <Text type="supporting">The encrypted token is still on disk. Reconnect starts long polling again without pasting the secret.</Text> : null}
        </VStack>
      ) : null}

      {tg ? (
        <Card padding={4}>
          <VStack gap={3}>
            <Heading level={2}>Pairing & agent channel</Heading>
            <Switch label="Auto-approve the first incoming chat" value={Boolean(tg.autoApproveFirst)} onChange={(checked) => void autoApprove(checked)} />
            <Text type="supporting">Off by default. Useful for a personal bot. Later chats still need explicit approval.</Text>
            <Text type="supporting">Hermes/OpenClaw-style channel controls. Grok Build stays the only execution runtime.</Text>
            <Switch label="Groups require @mention or reply" value={Boolean(tg.requireMention)} onChange={(checked) => void agentOptions({ requireMention: checked })} />
            <Switch label="React 👀 / ✅ / ❌ while a task runs" value={tg.reactions !== false} onChange={(checked) => void agentOptions({ reactions: checked })} />
            <Switch label="Quiet progress (notify only finals and approvals)" value={tg.notifications !== "all"} onChange={(checked) => void agentOptions({ notifications: checked ? "important" : "all" })} />
            <Switch label="Show Online / Offline on the bot profile" value={tg.statusIndicator !== false} onChange={(checked) => void agentOptions({ statusIndicator: checked })} />
            <Text type="supporting">Use /sethome in Telegram to deliver scheduled results to that chat{tg.homeChatId ? ` · home ${tg.homeChatId}` : ""}.</Text>
          </VStack>
        </Card>
      ) : null}

      {chats.pending.length ? (
        <VStack gap={2}>
          <Heading level={2}>Pairing requests</Heading>
          {chats.pending.map((chat) => (
            <Card key={chat.id} padding={3}>
              <HStack gap={2} align="center">
                <VStack gap={1}>
                  <Text weight="semibold">{chat.label}</Text>
                  <Text type="supporting">{chat.id}{chat.type ? ` · ${chat.type}` : ""} · {formatSeen(chat.lastSeenAt)}{chat.lastPreview ? ` · ${chat.lastPreview}` : ""}</Text>
                </VStack>
                <Button label="Approve" variant="primary" onClick={() => void approve(chat.id)} />
                <Button label="Deny" variant="secondary" onClick={() => void deny(chat.id)} />
                <Button label="Copy id" variant="secondary" onClick={() => copy(chat.id)} />
              </HStack>
            </Card>
          ))}
        </VStack>
      ) : null}

      <VStack gap={2}>
        <Heading level={2}>Authorized chats</Heading>
        {chats.allowed.length === 0 ? (
          <Text type="supporting">No chats are authorized yet. Message the bot, then approve the pairing request.</Text>
        ) : chats.allowed.map((chat) => (
          <Card key={chat.id} padding={3}>
            <HStack gap={2} align="center">
              <VStack gap={1}>
                <Text weight="semibold">{chat.label}</Text>
                <Text type="supporting">{chat.id}{chat.type ? ` · ${chat.type}` : ""} · {formatSeen(chat.lastSeenAt)}{chat.lastPreview ? ` · ${chat.lastPreview}` : ""}</Text>
              </VStack>
              <Button label="Copy id" variant="secondary" onClick={() => copy(chat.id)} />
              <Button label="Revoke" variant="secondary" onClick={() => void revoke(chat.id)} />
            </HStack>
          </Card>
        ))}
      </VStack>

      <Card padding={4}>
        <VStack gap={2}>
          <Heading level={2}>Diagnostics</Heading>
          {tg ? (
            <>
              {routeRow("Polling", tg.polling ? "Live long poll" : "Paused")}
              {routeRow("Webhook", tg.webhookCleared ? "Cleared for local polling" : "Unknown")}
              {routeRow("Command menu", tg.commandMenuOk ? "Registered" : "Not registered")}
              {routeRow("Last poll", formatSeen(tg.lastPollAt))}
              {routeRow("Last error", tg.lastError || tg.error || "None")}
              {routeRow("Bot id", String(tg.botId || "—"))}
              {routeRow("Allowed chats", String(tg.allowedCount ?? chats.allowed.length))}
              {routeRow("Pending chats", String(tg.pendingCount ?? chats.pending.length))}
            </>
          ) : <Text>Probing…</Text>}
        </VStack>
      </Card>

      {notice ? <Text>{notice}</Text> : null}
      <Text type="supporting">Do not reuse a bot token that another polling process is consuming. Unknown chats cannot run tasks until you approve them here.</Text>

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
