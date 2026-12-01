import { useCallback, useEffect, useMemo, useState } from "react"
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
import { Badge } from "@astryxdesign/core/Badge"
import { EmptyState } from "@astryxdesign/core/EmptyState"
import { Spinner } from "@astryxdesign/core/Spinner"
import { StatusDot } from "@astryxdesign/core/StatusDot"
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList"
import { marked } from "marked"
import DOMPurify from "dompurify"
import { PanelHeader, PANEL_PADDING } from "./PanelHeader"
import { cadenceLabel, relativeTime, runStatusVariant, statusLabel } from "./status-format"
import { activeWorkspaceProject } from "./project-select"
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
      <Text type="supporting">Nothing here yet.</Text>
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

type RunRecord = Awaited<ReturnType<typeof window.api.grokRuns.list>>[number]

const RUN_FILTERS = [
  { id: "all", label: "All" },
  { id: "failed", label: "Failed" },
  { id: "completed", label: "Completed" },
  { id: "running", label: "Running" },
] as const

export function RunsPanel() {
  const [runs, setRuns] = useState<RunRecord[] | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<(typeof RUN_FILTERS)[number]["id"]>("all")
  const reload = useCallback(async () => {
    try { setRuns(await window.api.grokRuns.list()) } catch { setRuns([]) }
  }, [])
  useEffect(() => { void reload() }, [reload])
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (runs ?? []).filter((r) => {
      if (filter === "failed" && runStatusVariant(r.status) !== "error") return false
      if (filter === "completed" && runStatusVariant(r.status) !== "success") return false
      if (filter === "running" && runStatusVariant(r.status) !== "info") return false
      if (q && !`${cleanRunTitle(r.prompt)} ${r.model ?? ""}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [runs, query, filter])
  const selected = visible.find((r) => r.id === selectedId) ?? runs?.find((r) => r.id === selectedId) ?? null
  const fmtDuration = (r: RunRecord) => {
    if (typeof r.latencyMs === "number") return `${(r.latencyMs / 1000).toFixed(1)}s`
    if (r.finishedAt) return `${((r.finishedAt - r.startedAt) / 1000).toFixed(1)}s`
    return "—"
  }
  return (
    <VStack gap={3} padding={PANEL_PADDING}>
      <PanelHeader
        title="Runs"
        description="Every agent run on this machine, newest first."
        actions={<Button label="Refresh" icon={<RefreshCw size={14} />} onClick={() => void reload()} />}
      />
      <HStack gap={2} align="center">
        <TextInput type="search" label="Search runs" value={query} onChange={setQuery} />
        {RUN_FILTERS.map((f) => (
          <Button key={f.id} label={f.label} size="sm" variant={filter === f.id ? "primary" : "secondary"} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} />
        ))}
      </HStack>
      {runs === null ? (
        <HStack gap={2} align="center"><Spinner size="sm" /><Text type="supporting">Loading runs…</Text></HStack>
      ) : runs.length === 0 ? (
        <EmptyState title="No runs yet" description="Runs appear here after the agent finishes a task in the Agents view." />
      ) : visible.length === 0 ? (
        <Text type="supporting">No runs match this filter.</Text>
      ) : (
        <div className="runs-layout">
          <div className="runs-list">
            {visible.slice(0, 60).map((r) => (
              <button key={r.id} className={`run-row${selectedId === r.id ? " run-row-active" : ""}`} onClick={() => setSelectedId(r.id)}>
                <HStack gap={2} align="center">
                  <Badge variant={runStatusVariant(r.status)} label={statusLabel(r.status)} />
                  <span className="row-title">{cleanRunTitle(r.prompt)}</span>
                </HStack>
                <span className="row-meta">{relativeTime(r.startedAt)} · {r.model ?? "default model"} · {fmtDuration(r)}</span>
              </button>
            ))}
          </div>
          {selected ? (
            <Card padding={4}>
              <VStack gap={3}>
                <Heading level={2}>{cleanRunTitle(selected.prompt)}</Heading>
                <MetadataList>
                  <MetadataListItem label="Status"><Badge variant={runStatusVariant(selected.status)} label={statusLabel(selected.status)} /></MetadataListItem>
                  <MetadataListItem label="Model">{selected.model ?? "—"}</MetadataListItem>
                  <MetadataListItem label="Started">{new Date(selected.startedAt).toLocaleString()}</MetadataListItem>
                  <MetadataListItem label="Duration">{fmtDuration(selected)}</MetadataListItem>
                  <MetadataListItem label="Tokens in / out">{`${selected.tokensIn ?? "—"} / ${selected.tokensOut ?? "—"}`}</MetadataListItem>
                  {typeof selected.costUsd === "number" ? <MetadataListItem label="Cost">{`$${selected.costUsd.toFixed(4)}`}</MetadataListItem> : null}
                  <MetadataListItem label="Workspace">{selected.cwd}</MetadataListItem>
                  {typeof selected.advisorCount === "number" ? <MetadataListItem label="Advisors">{`${selected.advisorCount} (${selected.advisorFailures ?? 0} failed)`}</MetadataListItem> : null}
                  {selected.error ? <MetadataListItem label="Error">{`${selected.errorClass ? `[${selected.errorClass}] ` : ""}${selected.error}`}</MetadataListItem> : null}
                </MetadataList>
                <details className="log-details">
                  <summary>Full prompt</summary>
                  <Text>{selected.prompt}</Text>
                </details>
                {selected.eventTail?.length ? (
                  <details className="log-details">
                    <summary>Last events</summary>
                    <VStack gap={1}>
                      {selected.eventTail.slice(-8).map((e, i) => (
                        <Text key={i} type="supporting">{e.type}{e.phase ? ` · ${e.phase}` : ""}{(e.data ?? e.message) ? ` — ${(e.data ?? e.message)!.slice(0, 160)}` : ""}</Text>
                      ))}
                    </VStack>
                  </details>
                ) : null}
              </VStack>
            </Card>
          ) : (
            <Text type="supporting">Select a run to see its details.</Text>
          )}
        </div>
      )}
    </VStack>
  )
}

export function SkillsPanel({ query = "" }: { query?: string }) {
  const skills = useList(() => window.api.skills.list())
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  if (skills === null) {
    return <HStack gap={2} align="center"><Spinner size="sm" /><Text type="supporting">Loading skills…</Text></HStack>
  }
  const q = query.trim().toLowerCase()
  const visible = q ? skills.filter((sk) => `${sk.name} ${sk.description}`.toLowerCase().includes(q)) : skills
  const selected = visible.find((sk) => sk.path === selectedPath) ?? null
  return (
    <VStack gap={2}>
      {skills.length === 0 ? (
        <Text type="supporting">No skills found.</Text>
      ) : visible.length === 0 ? (
        <Text type="supporting">No skills match your search.</Text>
      ) : visible.map((sk) => (
        <button key={sk.path} className={`ext-row${selectedPath === sk.path ? " ext-row-active" : ""}`} onClick={() => setSelectedPath(selectedPath === sk.path ? null : sk.path)}>
          <Text weight="semibold">{sk.name}</Text>
          <span className="row-desc">{sk.description}</span>
          <Badge variant="neutral" label={sk.scope} />
        </button>
      ))}
      {selected ? (
        <Card padding={4}>
          <VStack gap={2}>
            <Heading level={3}>{selected.name}</Heading>
            <Text>{selected.description}</Text>
            <Text type="supporting">{selected.path}</Text>
          </VStack>
        </Card>
      ) : null}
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
 * Extensions hub (UX redesign): one section, six tabs, searchable
 * compact rows with a click-for-detail card. The listings are
 * read-only (the underlying grok-local surfaces are list-only), and
 * the copy says where management lives instead of narrating IPC.
 */
export function ExtensionsPanel() {
  const [tab, setTab] = useState<ExtTab>("skills")
  const [ext, setExt] = useState<Awaited<ReturnType<typeof window.api.parity.extensions>> | null>(null)
  const [query, setQuery] = useState("")
  const [detail, setDetail] = useState<{ title: string; meta?: string; body?: string } | null>(null)
  const workflows = useList(() => window.api.backend.workflows())

  useEffect(() => {
    if (tab === "skills" || tab === "workflows" || ext !== null) return
    let live = true
    window.api.parity.extensions().then((v) => { if (live) setExt(v) }).catch(() => { if (live) setExt({ mcp: [], plugins: [], hooks: [], bundled: [], errors: { mcp: "extensions probe failed" } }) })
    return () => { live = false }
  }, [tab, ext])

  const personas = ext?.bundled.filter((b) => b.kind !== "workflow") ?? []
  const bundledWorkflows = ext?.bundled.filter((b) => b.kind === "workflow") ?? []
  const q = query.trim().toLowerCase()
  const matches = (text: string) => !q || text.toLowerCase().includes(q)
  const pick = (d: { title: string; meta?: string; body?: string }) =>
    setDetail((cur) => (cur?.title === d.title && cur?.meta === d.meta ? null : d))
  const loadingRow = (
    <HStack gap={2} align="center"><Spinner size="sm" /><Text type="supporting">Loading…</Text></HStack>
  )

  return (
    <VStack gap={4} padding={PANEL_PADDING}>
      <PanelHeader title="Extensions" description="Skills, servers and add-ons the agent can use." />
      <HStack gap={1} role="tablist" aria-label="Extensions">
        {EXT_TABS.map((t) => (
          <Button key={t.id} label={t.label} variant={tab === t.id ? "primary" : "secondary"} aria-pressed={tab === t.id} onClick={() => { setTab(t.id); setDetail(null) }} />
        ))}
      </HStack>
      <TextInput type="search" label="Search extensions" value={query} onChange={setQuery} />
      {tab === "skills" ? <SkillsPanel query={query} /> : null}
      {tab === "mcp" ? (
        <VStack gap={2}>
          <Text type="supporting">Model Context Protocol servers the agent can call. Add or remove servers in grok-local's own settings.</Text>
          {ext === null ? loadingRow : ext.errors.mcp ? <Text>Couldn't load servers — {ext.errors.mcp}</Text> : ext.mcp.filter((m) => matches(`${m.name} ${m.target}`)).length === 0 ? <Text type="supporting">No MCP servers match.</Text> :
            ext.mcp.filter((m) => matches(`${m.name} ${m.target}`)).map((m) => (
              <button key={m.name} className="ext-row" onClick={() => pick({ title: m.name, meta: m.target, body: m.scope ? `Scope: ${m.scope}` : undefined })}>
                <Text weight="semibold">{m.name}</Text>
                <span className="row-desc">{m.target}</span>
                {m.scope ? <Badge variant="neutral" label={m.scope} /> : null}
              </button>
            ))}
        </VStack>
      ) : null}
      {tab === "hooks" ? (
        <VStack gap={2}>
          <Text type="supporting">Automatic actions that run when agent events happen.</Text>
          {ext === null ? loadingRow : ext.errors.hooks ? <Text>Couldn't load hooks — {ext.errors.hooks}</Text> : ext.hooks.filter((h) => matches(`${h.event} ${h.target}`)).length === 0 ? <Text type="supporting">No hooks match.</Text> :
            ext.hooks.filter((h) => matches(`${h.event} ${h.target}`)).map((h, i) => (
              <button key={`${h.event}-${h.target}-${i}`} className="ext-row" onClick={() => pick({ title: h.event, meta: h.target, body: `${h.hookType} · ${h.status}` })}>
                <Text weight="semibold">{h.event}</Text>
                <span className="row-desc">{h.target}</span>
                <Badge variant="neutral" label={h.status} />
              </button>
            ))}
        </VStack>
      ) : null}
      {tab === "plugins" ? (
        <VStack gap={2}>
          <Text type="supporting">Plugins installed for grok-local. Install or remove plugins in grok-local's own settings.</Text>
          {ext === null ? loadingRow : ext.errors.plugins ? <Text>Couldn't load plugins — {ext.errors.plugins}</Text> : ext.plugins.filter((pl) => matches(`${pl.name} ${pl.source}`)).length === 0 ? <Text type="supporting">No plugins match.</Text> :
            ext.plugins.filter((pl) => matches(`${pl.name} ${pl.source}`)).map((pl) => (
              <button key={pl.id} className="ext-row" onClick={() => pick({ title: pl.name, meta: pl.id, body: pl.source || undefined })}>
                <Text weight="semibold">{pl.name}</Text>
                <span className="row-desc">{pl.source}</span>
              </button>
            ))}
        </VStack>
      ) : null}
      {tab === "personas" ? (
        <VStack gap={2}>
          <Text type="supporting">Built-in agents and personas that ship with grok-local.</Text>
          {ext === null ? loadingRow : personas.filter((b) => matches(b.name)).length === 0 ? <Text type="supporting">No personas match.</Text> :
            personas.filter((b) => matches(b.name)).map((b) => (
              <button key={`${b.kind}-${b.name}`} className="ext-row" onClick={() => pick({ title: b.name, body: `Built-in ${b.kind} shipped with grok-local.` })}>
                <Text weight="semibold">{b.name}</Text>
                <Badge variant="neutral" label={b.kind} />
              </button>
            ))}
        </VStack>
      ) : null}
      {tab === "workflows" ? (
        <VStack gap={2}>
          <Text type="supporting">Reusable scripted workflows. Start one from the Agents composer with /workflow followed by its name.</Text>
          {workflows === null ? loadingRow : (workflows.filter((w) => matches(`${w.name} ${w.description}`)).length === 0 && bundledWorkflows.filter((b) => matches(b.name)).length === 0) ? <Text type="supporting">No workflows match.</Text> : (
            <>
              {workflows.filter((w) => matches(`${w.name} ${w.description}`)).map((w) => (
                <button key={w.path} className="ext-row" onClick={() => pick({ title: w.name, meta: w.path, body: w.description || undefined })}>
                  <Text weight="semibold">{w.name}</Text>
                  <span className="row-desc">{w.description}</span>
                  <Badge variant="neutral" label={w.scope} />
                </button>
              ))}
              {bundledWorkflows.filter((b) => matches(b.name)).map((b) => (
                <button key={`bundled-${b.name}`} className="ext-row" onClick={() => pick({ title: b.name, body: "Workflow bundled with grok-local." })}>
                  <Text weight="semibold">{b.name}</Text>
                  <Badge variant="neutral" label="bundled" />
                </button>
              ))}
            </>
          )}
        </VStack>
      ) : null}
      {detail ? (
        <Card padding={4}>
          <VStack gap={2}>
            <Heading level={3}>{detail.title}</Heading>
            {detail.meta ? <Text type="supporting">{detail.meta}</Text> : null}
            {detail.body ? <Text>{detail.body}</Text> : null}
          </VStack>
        </Card>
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

type CadencePreset = "once" | "hourly" | "daily" | "weekly" | "custom"
const CADENCE_MINUTES: Record<Exclude<CadencePreset, "custom">, number> = { once: 0, hourly: 60, daily: 1440, weekly: 10080 }

function presetForMinutes(m: number): CadencePreset {
  if (m === 0) return "once"
  if (m === 60) return "hourly"
  if (m === 1440) return "daily"
  if (m === 10080) return "weekly"
  return "custom"
}

export function ScheduledPanel() {
  const [tasks, setTasks] = useState<ScheduleTask[] | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [prompt, setPrompt] = useState("")
  const [cwd, setCwd] = useState("")
  const [model, setModel] = useState("")
  const [when, setWhen] = useState("")
  const [preset, setPreset] = useState<CadencePreset>("once")
  const [customMinutes, setCustomMinutes] = useState(30)
  const [enabled, setEnabled] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const projects = useShell((st) => st.projects)
  const activeProjectId = useShell((st) => st.activeProjectId)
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
      notify({ kind: "error", title: "Couldn't change the schedule", body: e instanceof Error ? e.message : String(e) })
    }
  }
  const resetForm = () => {
    setName("")
    setPrompt("")
    setModel("")
    setWhen("")
    setPreset("once")
    setCustomMinutes(30)
    setEnabled(true)
    setError(null)
  }
  const startCreate = () => {
    resetForm()
    setEditingId(null)
    setCwd(activeWorkspaceProject(projects, activeProjectId)?.path ?? "")
    setCreating(true)
  }
  const startEdit = (t: ScheduleTask) => {
    setCreating(false)
    setEditingId(t.id)
    setName(t.name)
    setPrompt(t.prompt)
    setCwd(t.cwd)
    setModel(t.model ?? "")
    setWhen(toLocalInputValue(t.runAt))
    setPreset(presetForMinutes(t.repeatMinutes ?? 0))
    setCustomMinutes(t.repeatMinutes && t.repeatMinutes > 0 ? t.repeatMinutes : 30)
    setEnabled(t.enabled)
    setError(null)
  }
  const minutes = preset === "custom" ? customMinutes : CADENCE_MINUTES[preset]
  const canSave = Boolean(name.trim() && prompt.trim() && cwd.trim() && when)
  const save = async () => {
    if (!canSave) return
    const runAt = new Date(when).getTime()
    if (!Number.isFinite(runAt)) { setError("Pick a valid date and time."); return }
    try {
      if (creating) {
        const created = await window.api.schedules.add({ name, prompt, cwd, model: model || undefined, runAt, repeatMinutes: minutes })
        if (!enabled) await window.api.schedules.toggle(created.id, false)
        setCreating(false)
      } else if (editingId) {
        await window.api.schedules.update(editingId, { name, prompt, cwd, model, runAt, repeatMinutes: minutes, enabled })
        setEditingId(null)
      }
      setError(null)
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  const runNow = async (t: ScheduleTask) => {
    try {
      await window.api.schedules.runNow(t.id)
      notify({ kind: "info", title: "Schedule started", body: `"${t.name}" is running now.` })
      await reload()
    } catch (e) {
      notify({ kind: "error", title: "Couldn't start the schedule", body: e instanceof Error ? e.message : String(e) })
    }
  }
  const remove = async (t: ScheduleTask) => {
    try {
      await window.api.schedules.remove(t.id)
      setConfirmDeleteId(null)
      await reload()
    } catch (e) {
      notify({ kind: "error", title: "Couldn't delete the schedule", body: e instanceof Error ? e.message : String(e) })
    }
  }
  const formOpen = creating || editingId !== null
  return (
    <VStack gap={3} padding={PANEL_PADDING}>
      <PanelHeader
        title="Scheduled"
        description="Prompts that run on their own — once, hourly, daily or weekly."
        actions={<Button label="New schedule" variant="primary" isDisabled={formOpen} onClick={startCreate} />}
      />
      {formOpen ? (
        <Card padding={4}>
          <VStack gap={2}>
            <Heading level={2}>{creating ? "New schedule" : "Edit schedule"}</Heading>
            <TextInput label="Name" value={name} onChange={setName} />
            <TextArea label="Prompt" value={prompt} onChange={setPrompt} />
            <TextInput label="Workspace" value={cwd} onChange={setCwd} />
            <TextInput label="Model (blank = default)" value={model} onChange={setModel} />
            <Text type="supporting">First run</Text>
            <input className="composer-input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            <Text type="supporting">Repeat</Text>
            <select className="composer-select" aria-label="Repeat" value={preset} onChange={(e) => setPreset(e.target.value as CadencePreset)}>
              <option value="once">Does not repeat</option>
              <option value="hourly">Hourly</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="custom">Custom interval…</option>
            </select>
            {preset === "custom" ? <NumberInput label="Repeat every (minutes)" value={customMinutes} onChange={setCustomMinutes} /> : null}
            <Switch label="Enabled" value={enabled} onChange={setEnabled} />
            {error ? <Text type="supporting">{error}</Text> : null}
            <HStack gap={2}>
              <Button label={creating ? "Create schedule" : "Save changes"} variant="primary" isDisabled={!canSave} onClick={() => void save()} />
              <Button label="Cancel" variant="secondary" onClick={() => { setCreating(false); setEditingId(null); setError(null) }} />
            </HStack>
          </VStack>
        </Card>
      ) : null}
      {tasks === null ? (
        <HStack gap={2} align="center"><Spinner size="sm" /><Text type="supporting">Loading schedules…</Text></HStack>
      ) : tasks.length === 0 && !formOpen ? (
        <EmptyState
          title="No scheduled tasks"
          description="Schedule a prompt to run later — a morning summary, a nightly check, anything you'd otherwise have to remember."
          actions={<Button label="New schedule" variant="primary" onClick={startCreate} />}
        />
      ) : (
        tasks.map((t) => (
          <Card key={t.id} padding={3}>
            <VStack gap={2}>
              <HStack gap={2} align="center">
                <Text weight="semibold">{t.name}</Text>
                {t.running ? <Badge variant="info" label="Running" /> : null}
                {t.lastStatus ? <Badge variant={runStatusVariant(t.lastStatus)} label={`Last: ${statusLabel(t.lastStatus)}`} /> : null}
              </HStack>
              <Text type="supporting">
                {cadenceLabel(t.repeatMinutes)} · next {relativeTime(t.nextRunAt)} ({new Date(t.nextRunAt).toLocaleString()})
              </Text>
              <HStack gap={2} align="center">
                <Switch label="Enabled" value={t.enabled} onChange={(v) => void toggle(t.id, v)} />
                <Button label="Edit" variant="secondary" onClick={() => startEdit(t)} />
                <Button label="Run now" variant="secondary" onClick={() => void runNow(t)} />
                {confirmDeleteId === t.id ? (
                  <>
                    <Button label="Confirm delete" variant="destructive" onClick={() => void remove(t)} />
                    <Button label="Keep" variant="secondary" onClick={() => setConfirmDeleteId(null)} />
                  </>
                ) : (
                  <Button label="Delete" variant="secondary" onClick={() => setConfirmDeleteId(t.id)} />
                )}
              </HStack>
            </VStack>
          </Card>
        ))
      )}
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
      <Heading level={2}>Health</Heading>
      <Text type="supporting">Checks that everything the app depends on is reachable.</Text>
      {data ? (
        <>
          {row("grok-local CLI", data.backend.available, `${data.backend.command} ${data.backend.version ?? ""}`.trim())}
          {row("Model catalog", data.models.models.length > 0, `${data.models.models.length} models · default ${data.models.defaultModel ?? "—"}`)}
          {row("SystemOne shim", data.systemone.shimHealthy, `${data.systemone.shimUrl} · ${data.systemone.decisionModel} / ${data.systemone.fastModel}`)}
          {row("LM Studio", data.studio.lmStudio.reachable, `${data.studio.lmStudio.baseUrl} · ${data.studio.lmStudio.loaded} loaded / ${data.studio.lmStudio.total} models`)}
          {data.studio.configured ? row("Local Studio controller", data.studio.reachable, data.studio.reachable ? data.studio.baseUrl : `${data.studio.baseUrl} — the controller isn't responding. Check that the Local Studio controller app is running, then re-run the checks.`) : null}
        </>
      ) : (
        <HStack gap={2} align="center"><Spinner size="sm" /><Text type="supporting">Running checks…</Text></HStack>
      )}
      <Button label="Re-run checks" icon={<RefreshCw size={14} />} onClick={() => void refresh()} />
    </VStack>
  )
}

const SETTINGS_TABS = [
  { id: "health", label: "Health" },
  { id: "appearance", label: "Appearance" },
  { id: "providers", label: "Providers" },
  { id: "moa", label: "Mixture of Agents" },
  { id: "app", label: "App & CLI" },
] as const
type SettingsTab = (typeof SETTINGS_TABS)[number]["id"]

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
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("appearance")
  const [expandedProvider, setExpandedProvider] = useState<string | null>(null)
  const settingsTabRequest = useShell((st) => st.settingsTabRequest)
  const clearSettingsTabRequest = useShell((st) => st.clearSettingsTabRequest)

  useEffect(() => {
    if (!settingsTabRequest) return
    if ((SETTINGS_TABS as readonly { id: string }[]).some((t) => t.id === settingsTabRequest)) {
      setSettingsTab(settingsTabRequest as SettingsTab)
    }
    clearSettingsTabRequest()
  }, [settingsTabRequest, clearSettingsTabRequest])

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
    <VStack gap={4} padding={PANEL_PADDING}>
      <PanelHeader title="Settings" description="Appearance, providers, and app health." />
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {SETTINGS_TABS.map((t) => (
            <button
              key={t.id}
              className={`side-item${settingsTab === t.id ? " side-item-active" : ""}`}
              aria-current={settingsTab === t.id ? "page" : undefined}
              onClick={() => setSettingsTab(t.id)}
            >
              <Text>{t.label}</Text>
            </button>
          ))}
        </nav>
        <div className="settings-content">
      {settingsTab === "appearance" ? (
      <VStack gap={2}>
        <Heading level={2}>Appearance</Heading>
        <Text type="supporting">Choose a light or dark appearance, or follow your system.</Text>
        <HStack gap={1} role="group" aria-label="Theme mode">
          {(["system", "light", "dark"] as ThemeMode[]).map((m) => (
            <Button key={m} label={m} variant={themeMode === m ? "primary" : "secondary"} aria-pressed={themeMode === m} onClick={() => setThemeMode(m)} />
          ))}
        </HStack>
      </VStack>
      ) : null}
      {settingsTab === "app" ? (
      <VStack gap={2}>
        <Heading level={2}>grok-local CLI</Heading>
        {backend === null ? <Text>Loading…</Text> : (
          <>
            {kv("Binary", backend.command)}
            {kv("Version", backend.version ?? "\u2014")}
            {kv("Available", backend.available ? "yes" : `no \u2014 ${backend.error ?? ""}`)}
          </>
        )}
        {update ? kv("Fork update", update.updateAvailable ? `${update.currentVersion} \u2192 ${update.latestVersion} available` : `up to date (${update.currentVersion})`) : null}
        <Text type="supporting">The grok-local command this app runs. Updates are checked with grok-local's own updater.</Text>
      </VStack>
      ) : null}
      {settingsTab === "providers" ? (
      <VStack gap={2}>
        <Heading level={2}>Providers & API keys</Heading>
        <Text type="supporting">Keys are stored encrypted by the operating system and are never shown here — the app only knows whether a key is saved.</Text>
        {providers === null ? <Text>Loading…</Text> : providers.length === 0 ? <Text type="supporting">No providers configured.</Text> :
          providers.map((pr) => (
            <Card key={pr.id} padding={3}>
              <VStack gap={2}>
                <HStack gap={2} align="center">
                  <Text weight="semibold">{pr.label}</Text>
                  <Badge variant={pr.configured ? "success" : "neutral"} label={pr.configured ? "Key saved" : "No key"} />
                  <Text type="supporting">{pr.modelId || "no model set"}</Text>
                  <div style={{ marginLeft: "auto" }}>
                    <Button label={expandedProvider === pr.id ? "Close" : "Edit"} size="sm" variant="secondary" onClick={() => setExpandedProvider(expandedProvider === pr.id ? null : pr.id)} />
                  </div>
                </HStack>
                {expandedProvider === pr.id ? (
                  <>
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
                  </>
                ) : null}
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
      ) : null}
      {settingsTab === "moa" ? (
      <VStack gap={2}>
        <Heading level={2}>Mixture of Agents</Heading>
        <Text type="supporting">Several models answer in parallel; one acting model combines their advice and does the work. Advisors only advise — they never run tools, and their answers stay private.</Text>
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
              <NumberInput label="Advisor budget (tokens)" value={moa.referenceTokenBudget} onChange={(v) => void saveMoa({ ...moa, referenceTokenBudget: v })} />
              {moaError ? <Text type="supporting">{moaError}</Text> : null}
            </VStack>
          </Card>
        )}
      </VStack>
      ) : null}
      {settingsTab === "app" ? (
      <VStack gap={2}>
        <Heading level={2}>App</Heading>
        {kv("Desktop version", appVersion ?? "\u2014")}
      </VStack>
      ) : null}
      {settingsTab === "health" ? <HealthPanel /> : null}
      {settingsTab === "app" ? (
      <VStack gap={2}>
        <Heading level={2}>Not here yet</Heading>
        <Text type="supporting">
          A few settings still live in the classic view: run defaults (transport, permission mode, allow/deny lists),
          memory paths and embedding choice, and host-control scripts. Everything else — providers, keys,
          Mixture of Agents, schedules — is set here.
        </Text>
      </VStack>
      ) : null}
        </div>
      </div>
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
      notify({ kind: "error", title: "Couldn't save pins", body: e instanceof Error ? e.message : String(e) })
    } finally {
      setPinBusy(false)
    }
  }, [])

  const route = (status?.lastDecision ?? null) as LastRoute | null

  return (
    <VStack gap={4} padding={PANEL_PADDING}>
      <PanelHeader
        title="Runtime"
        description="SystemOne — the decision layer that picks models and thinking effort."
        actions={<Button label="Refresh" icon={<RefreshCw size={14} />} onClick={() => void refresh()} />}
      />
      {error ? <Text>Couldn't reach SystemOne — {error}</Text> : null}
      {!status && !error ? (
        <HStack gap={2} align="center"><Spinner size="sm" /><Text type="supporting">Checking SystemOne…</Text></HStack>
      ) : null}
      {status ? (
        <>
          <Card padding={4} variant={status.shimHealthy ? "green" : "red"}>
            <VStack gap={2}>
              <Heading level={2}>Decision service</Heading>
              <HStack gap={2} align="center">
                <StatusDot variant={status.shimHealthy ? "success" : "error"} label="Decision service health" />
                <Text>{status.shimHealthy ? "Healthy" : "Not responding"}</Text>
              </HStack>
              <Text type="supporting">{status.shimUrl} — a small local service that answers SystemOne's decisions. This panel only checks that it's alive.</Text>
            </VStack>
          </Card>
          <Card padding={4}>
            <VStack gap={2}>
              <Heading level={2}>Decision models</Heading>
              <MetadataList>
                <MetadataListItem label="Decision model">{status.decisionModel}</MetadataListItem>
                <MetadataListItem label="Fast model">{status.fastModel}</MetadataListItem>
              </MetadataList>
              <Text type="supporting">The two models SystemOne decides with. They're set by grok-local and don't change here.</Text>
            </VStack>
          </Card>
          <Card padding={4}>
            <VStack gap={2}>
              <Heading level={2}>Pins</Heading>
              <Text type="supporting">Model selection</Text>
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
              <Text type="supporting">Pinned uses the model you picked. Auto lets SystemOne choose per task — choosing Auto here never loads or unloads a model by itself.</Text>
              <Text type="supporting">Thinking effort</Text>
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
              {pinError ? <Text>Couldn't save — {pinError}</Text> : null}
              <Text type="supporting">Auto lets SystemOne route the reasoning effort per task; any other level pins it. Changes apply to the next session — a running session keeps its current settings.</Text>
            </VStack>
          </Card>
          <Card padding={4}>
            <VStack gap={2}>
              <Heading level={2}>Last decision</Heading>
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
                  <Text type="supporting">From the last run SystemOne routed. When it wasn't sure which model or effort to use, a tie-break decision runs automatically — the fields above show whether one did.</Text>
                </>
              ) : (
                <Text type="supporting">No decisions recorded yet. This fills in after SystemOne routes a run.</Text>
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
    <VStack gap={4} padding={PANEL_PADDING}>
      <PanelHeader
        title="Memory"
        description="What the agent remembers between sessions."
        actions={<Button label="Refresh" icon={<RefreshCw size={14} />} onClick={() => void refresh()} />}
      />
      <Card padding={4}>
        <VStack gap={2}>
          <Heading level={2}>What grok-local remembers</Heading>
          <Text type="supporting">Notes the agent keeps as files on this Mac (~/.grok-local/memory). These are the memories the agent itself reads at the start of a session.</Text>
          {grokMem === null ? (
            <HStack gap={2} align="center"><Spinner size="sm" /><Text type="supporting">Loading memory files…</Text></HStack>
          ) : grokMem.files.length === 0 ? <Text type="supporting">No memory files found.</Text> : (
            <>
              {grokMem.files.map((f) => (
                <HStack key={f.name} gap={2}>
                  <Text weight="semibold">{f.name}</Text>
                  <Text type="supporting">{f.size} bytes · {relativeTime(f.updatedAt)}</Text>
                </HStack>
              ))}
              {grokMem.headings.length ? <Text type="supporting">MEMORY.md sections: {grokMem.headings.join(" · ")}</Text> : null}
              <Text type="supporting">{grokMem.memoryV2Entries} structured memory entries on disk. This panel lists names and sizes only — open a file in Workspace to read or edit it.</Text>
            </>
          )}
        </VStack>
      </Card>
      <Card padding={4}>
        <VStack gap={2}>
          <Heading level={2}>Desktop long-term memory</Heading>
          <Text type="supporting">The desktop app's own recall store, separate from grok-local's files above — this is the store the app searches when it needs to recall something.</Text>
          {duckError ? <Text>Couldn't check the memory store — {duckError}</Text> : duck === null ? (
            <HStack gap={2} align="center"><Spinner size="sm" /><Text type="supporting">Checking the memory store…</Text></HStack>
          ) : (
            <>
              <MetadataList>
                <MetadataListItem label="Enabled">{duck.enabled ? "Yes" : "No"}</MetadataListItem>
                <MetadataListItem label="Available">{duck.available ? "Yes" : "No"}</MetadataListItem>
                <MetadataListItem label="Embeddings">{`${duck.embeddingProvider}${duck.embeddingModel ? ` · ${duck.embeddingModel}` : ""}`}</MetadataListItem>
                {duck.repository ? <MetadataListItem label="Repository">{duck.repository}</MetadataListItem> : null}
                {duck.stats ? <MetadataListItem label="Chunks / entities">{`${duck.stats.vector_chunks ?? "—"} / ${duck.stats.graph_entities ?? "—"}`}</MetadataListItem> : null}
                {duck.error ? <MetadataListItem label="Error">{duck.error}</MetadataListItem> : null}
              </MetadataList>
            </>
          )}
        </VStack>
      </Card>
    </VStack>
  )
}

/**
 * Plans panel (UX redesign): agentflow plans from
 * ~/.grok-local/agentflow/plans, newest first, with relative dates
 * and a detail view that renders the selected plan's markdown (via
 * the read-only parity plan-body fetch). Filenames and UUIDs stop
 * being titles when a plan has no heading.
 */
export function PlansPanel() {
  const [plans, setPlans] = useState<Awaited<ReturnType<typeof window.api.parity.plans>> | null>(null)
  const [query, setQuery] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [body, setBody] = useState<string | null>(null)
  const [bodyLoading, setBodyLoading] = useState(false)
  const reload = useCallback(async () => {
    try { setPlans(await window.api.parity.plans()) } catch { setPlans([]) }
  }, [])
  useEffect(() => { void reload() }, [reload])
  useEffect(() => {
    if (!selectedId) { setBody(null); return }
    let live = true
    setBodyLoading(true)
    window.api.parity.planBody(selectedId)
      .then((b) => { if (live) { setBody(b); setBodyLoading(false) } })
      .catch(() => { if (live) { setBody(null); setBodyLoading(false) } })
    return () => { live = false }
  }, [selectedId])
  const planTitle = (pl: NonNullable<typeof plans>[number]) => (pl.title && pl.title !== pl.id ? pl.title : "Untitled plan")
  const q = query.trim().toLowerCase()
  const visible = (plans ?? []).filter((pl) => !q || planTitle(pl).toLowerCase().includes(q))
  const selected = visible.find((pl) => pl.id === selectedId) ?? null
  const bodyHtml = useMemo(
    () => (body ? DOMPurify.sanitize(marked.parse(body, { async: false }) as string) : null),
    [body],
  )
  return (
    <VStack gap={3} padding={PANEL_PADDING}>
      <PanelHeader
        title="Plans"
        description="Plans the agent has written, newest first. Select one to read it."
        actions={<Button label="Refresh" icon={<RefreshCw size={14} />} onClick={() => void reload()} />}
      />
      <TextInput type="search" label="Search plans" value={query} onChange={setQuery} />
      {plans === null ? (
        <HStack gap={2} align="center"><Spinner size="sm" /><Text type="supporting">Loading plans…</Text></HStack>
      ) : plans.length === 0 ? (
        <EmptyState title="No plans yet" description="When the agent writes a plan before a big task, it shows up here." />
      ) : visible.length === 0 ? (
        <Text type="supporting">No plans match your search.</Text>
      ) : (
        <div className="runs-layout">
          <div className="runs-list">
            {visible.map((pl) => (
              <button key={pl.id} className={`run-row${selectedId === pl.id ? " run-row-active" : ""}`} onClick={() => setSelectedId(pl.id)}>
                <span className="row-title">{planTitle(pl)}</span>
                <span className="row-meta">{relativeTime(pl.updatedAt)}</span>
              </button>
            ))}
          </div>
          {selected ? (
            <Card padding={4}>
              <VStack gap={3}>
                <Heading level={2}>{planTitle(selected)}</Heading>
                <Text type="supporting">Updated {relativeTime(selected.updatedAt)} · {new Date(selected.updatedAt).toLocaleString()}</Text>
                {bodyLoading ? (
                  <HStack gap={2} align="center"><Spinner size="sm" /><Text type="supporting">Loading plan…</Text></HStack>
                ) : bodyHtml ? (
                  <div className="md" dangerouslySetInnerHTML={{ __html: bodyHtml }} />
                ) : (
                  <Text type="supporting">This plan's text couldn't be read.</Text>
                )}
              </VStack>
            </Card>
          ) : (
            <Text type="supporting">Select a plan to read it.</Text>
          )}
        </div>
      )}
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
  const [confirmForget, setConfirmForget] = useState(false)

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
    <VStack gap={4} padding={PANEL_PADDING}>
      <PanelHeader
        title="Telegram"
        description="Chat with the agent from your phone."
        actions={<Button label="Refresh" icon={<RefreshCw size={14} />} onClick={() => void refresh(tg ? !tg.polling : false)} />}
      />
      {error ? <Text>Couldn't load Telegram status — {error}</Text> : null}

      <HStack gap={2}>
        {[
          { label: "Bot token", state: hasToken ? "done" : "todo" },
          { label: "Polling", state: live ? "done" : hasToken && (tg?.lastError || tg?.error) ? "failed" : "todo" },
          { label: "Approve a chat", state: chats.allowed.length ? "done" : "todo" },
        ].map((step, i) => (
          <Text key={step.label} weight={step.state === "done" ? "semibold" : "normal"}>
            {i + 1}. {step.label}
            {step.state === "done" ? " ✓" : step.state === "failed" ? " ✕ — needs attention" : ""}
          </Text>
        ))}
      </HStack>

      <Card padding={4} variant={phaseVariant}>
        <VStack gap={1}>
          <Text weight="semibold">
            {tg ? telegramPhaseLabel(tg) : "Loading…"}
            {tg?.username ? ` · @${tg.username}` : ""}
            {tg?.firstName ? ` · ${tg.firstName}` : ""}
          </Text>
          {tg && (tg.lastError || tg.error) ? (
            <Text type="supporting">{tg.lastError || tg.error} · Last poll: {formatSeen(tg.lastPollAt)}</Text>
          ) : null}
        </VStack>
      </Card>

      {tg && !hasToken ? (
        <Card padding={4}>
          <VStack gap={3}>
            <Heading level={2}>Pair a dedicated BotFather bot</Heading>
            <Text type="supporting">Create a bot with BotFather, then paste its token here. The token is checked with Telegram, stored encrypted on this Mac, and never shown again.</Text>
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
          </HStack>
          <HStack gap={2}>
            {confirmForget ? (
              <>
                <Button label="Confirm remove token" variant="destructive" onClick={() => { setConfirmForget(false); void forget() }} />
                <Button label="Keep token" variant="secondary" onClick={() => setConfirmForget(false)} />
              </>
            ) : (
              <Button label="Remove token" variant="secondary" onClick={() => setConfirmForget(true)} />
            )}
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
          ) : <Text>Loading…</Text>}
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
          ) : <Text>Loading…</Text>}
          <Text type="supporting">The remote agent recalls from the desktop's long-term memory. Full memory status lives in the Memory section.</Text>
        </VStack>
      </Card>
    </VStack>
  )
}
