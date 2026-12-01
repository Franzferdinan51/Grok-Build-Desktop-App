/**
 * AgentsWindow — Phase 2 slice.
 *
 * Sessions browser (left) + streaming transcript with structured cards
 * (centre) + context inspector (right). Transport is ACP via the existing
 * preload API (backend.run defaults to ACP since Phase 0). The main
 * process admits concurrent runs (run registry, per-run cancel — events
 * carry runId), but this window still presents one transcript, so the
 * composer queues prompts while a run is live and drains on end.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { marked } from "marked"
import DOMPurify from "dompurify"
import { VStack } from "@astryxdesign/core/VStack"
import { HStack } from "@astryxdesign/core/HStack"
import { Heading } from "@astryxdesign/core/Heading"
import { Text } from "@astryxdesign/core/Text"
import { Card } from "@astryxdesign/core/Card"
import { Button } from "@astryxdesign/core/Button"
import { Send, Square } from "lucide-react"
import { notify, useShell } from "./store"
import { needsRichRendering } from "./rich-content"
import { buildThreadFromLive } from "./thread-persist"
import { activeWorkspaceProject } from "./project-select"
import { applyMention, filterMentionFiles, findMentionQuery, type MentionQuery } from "./composer-mentions"

type BackendEvent = Parameters<Parameters<typeof window.api.backend.onEvent>[0]>[0]
type PermissionRequest = Parameters<Parameters<typeof window.api.backend.onPermissionRequest>[0]>[0]
type Thread = Awaited<ReturnType<typeof window.api.conversations.get>>
type Summary = Awaited<ReturnType<typeof window.api.conversations.summaries>>[number]

type LogEntry = { kind: "text" | "thought" | "error" | "phase" | "plan" | "tool" | "usage"; content: string }
type LiveMsg = { role: "user" | "assistant"; logs: LogEntry[]; id?: string; createdAt?: number }

/** Resolved dark mode (shell theme + OS preference), same pattern as EditorTabs. */
function useResolvedDark(): boolean {
  const themeMode = useShell((s) => s.themeMode)
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const fn = () => setSystemDark(mq.matches)
    mq.addEventListener("change", fn)
    return () => mq.removeEventListener("change", fn)
  }, [])
  return themeMode === "dark" || (themeMode === "system" && systemDark)
}

function Markdown({ source }: { source: string }) {
  const dark = useResolvedDark()
  const rich = useMemo(() => needsRichRendering(source), [source])
  const plainHtml = useMemo(
    () => DOMPurify.sanitize(marked.parse(source, { async: false }) as string),
    [source],
  )
  const [richHtml, setRichHtml] = useState<string | null>(null)
  useEffect(() => {
    if (!rich) {
      setRichHtml(null)
      return
    }
    let live = true
    // Phase 8: shiki + KaTeX + Mermaid live in ./rich-render, loaded only
    // when a message actually contains code fences or math, so the heavy
    // libraries stay out of the initial chunk.
    import("./rich-render")
      .then((m) => m.renderRichMarkdown(source, { dark }))
      .then((html) => {
        if (live)
          setRichHtml(
            DOMPurify.sanitize(html, {
              USE_PROFILES: { html: true, svg: true, svgFilters: true, mathMl: true },
            }),
          )
      })
      .catch(() => {
        if (live) setRichHtml(null)
      })
    return () => {
      live = false
    }
  }, [source, rich, dark])
  // The plain marked render is the interim while the rich chunk loads and
  // the fallback if anything in it fails: code shows unhighlighted and
  // math as literal text rather than breaking the transcript.
  return <div className="md" dangerouslySetInnerHTML={{ __html: richHtml ?? plainHtml }} />
}

function LogCard({ log }: { log: LogEntry }) {
  if (log.kind === "text") return <Markdown source={log.content} />
  if (log.kind === "thought")
    return (
      <details className="log-details">
        <summary>Thinking</summary>
        <Text type="supporting">{log.content}</Text>
      </details>
    )
  if (log.kind === "plan")
    return (
      <Card padding={3} variant="blue">
        <Text weight="semibold">Plan</Text>
        <Text>{log.content}</Text>
      </Card>
    )
  if (log.kind === "tool")
    return (
      <Card padding={3} variant="muted">
        <Text weight="semibold">Tool</Text> <Text>{log.content}</Text>
      </Card>
    )
  if (log.kind === "error")
    return (
      <Card padding={3} variant="red">
        <Text>{log.content}</Text>
      </Card>
    )
  return <Text type="supporting">{log.kind === "usage" ? `Usage: ${log.content}` : log.content}</Text>
}

export function AgentsWindow() {
  const [summaries, setSummaries] = useState<Summary[]>([])
  const [thread, setThread] = useState<Thread | null>(null)
  const [live, setLive] = useState<LiveMsg[]>([])
  const [running, setRunning] = useState(false)
  const [queue, setQueue] = useState<string[]>([])
  const [draft, setDraft] = useState("")
  const [models, setModels] = useState<string[]>([])
  const [modelInfo, setModelInfo] = useState<Map<string, { loaded?: boolean; contextLength?: number }>>(new Map())
  const [model, setModel] = useState<string>("")
  const [permission, setPermission] = useState<PermissionRequest | null>(null)
  const [sessionId, setSessionId] = useState<string>("")
  const [usage, setUsage] = useState<string>("")
  const [workspace, setWorkspace] = useState<string>("")
  const [mention, setMention] = useState<(MentionQuery & { files: string[]; index: number }) | null>(null)
  const [attachments, setAttachments] = useState<{ name: string; dataUrl: string }[]>([])
  const filesCacheRef = useRef<string[]>([])
  const filesWorkspaceRef = useRef<string>("")
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const liveRef = useRef<LiveMsg[]>([])
  const currentRunRef = useRef<string>("")
  const threadRef = useRef<Thread | null>(null)
  const sessionRef = useRef<string>("")
  const runningRef = useRef(false)
  const queueRef = useRef<string[]>([])
  const scrollRef = useRef<HTMLDivElement>(null)

  const setLiveBoth = (msgs: LiveMsg[]) => { liveRef.current = msgs; setLive(msgs) }
  const setQueueBoth = (q: string[]) => { queueRef.current = q; setQueue(q) }

  const refreshSummaries = useCallback(async () => {
    try { setSummaries(await window.api.conversations.summaries()) } catch { /* best effort */ }
  }, [])

  useEffect(() => {
    void refreshSummaries()
    window.api.backend.models().then((c) => {
      setModels(c.models)
      // Loaded state is display-only: the picker never loads/unloads.
      setModelInfo(new Map((c.details ?? []).map((d) => [d.id, { loaded: d.loaded, contextLength: d.contextLength }])))
      if (c.defaultModel) setModel(c.defaultModel)
    }).catch(() => {})
  }, [refreshSummaries])

  const shellProjects = useShell((s) => s.projects)
  const shellActiveId = useShell((s) => s.activeProjectId)
  useEffect(() => {
    const active = activeWorkspaceProject(shellProjects, shellActiveId)
    if (active) setWorkspace(active.path)
  }, [shellProjects, shellActiveId])

  const appendLog = useCallback((log: LogEntry) => {
    const msgs = [...liveRef.current]
    const last = msgs[msgs.length - 1]
    if (!last || last.role !== "assistant") return
    const logs = [...last.logs]
    const prev = logs[logs.length - 1]
    if (prev && prev.kind === log.kind && (log.kind === "text" || log.kind === "thought")) {
      logs[logs.length - 1] = { kind: log.kind, content: prev.content + log.content }
    } else logs.push(log)
    msgs[msgs.length - 1] = { ...last, logs }
    setLiveBoth(msgs)
  }, [])

  // Persist the finished run into the shared conversation store so it
  // appears in the sessions browser (same store the Solid UI uses).
  const persistRun = useCallback(async () => {
    if (!workspace) return
    const built = buildThreadFromLive({
      id: threadRef.current?.id ?? crypto.randomUUID(),
      existing: threadRef.current,
      workspace,
      model: model || undefined,
      sessionId: sessionRef.current || undefined,
      messages: liveRef.current,
      now: Date.now(),
      createId: () => crypto.randomUUID(),
    })
    try {
      const saved = await window.api.conversations.save(built)
      threadRef.current = saved
      setThread(saved)
      void refreshSummaries()
    } catch { /* best effort — transcript stays live in the window */ }
  }, [workspace, model, refreshSummaries])

  const send = useCallback(async (prompt: string) => {
    if (!workspace) {
      notify({ kind: "error", title: "No workspace", body: "Add a project first — runs need a working directory." })
      return
    }
    runningRef.current = true
    setRunning(true)
    setLiveBoth([...liveRef.current, { role: "user", logs: [{ kind: "text", content: prompt }] }, { role: "assistant", logs: [] }])
    try {
      await window.api.backend.run({ prompt, cwd: workspace, threadId: threadRef.current?.id, model: model || undefined, transport: "acp" })
    } catch (e) {
      appendLog({ kind: "error", content: e instanceof Error ? e.message : String(e) })
    } finally {
      await persistRun()
    }
  }, [workspace, model, appendLog, persistRun])

  // One event subscription for the window's lifetime.
  useEffect(() => {
    const offEvent = window.api.backend.onEvent((event: BackendEvent) => {
      if (typeof event.runId === "string" && event.runId) currentRunRef.current = event.runId
      const type = event.type
      if (type === "text" && typeof event.data === "string") appendLog({ kind: "text", content: event.data })
      else if (type === "thought" && typeof event.data === "string") appendLog({ kind: "thought", content: event.data })
      else if (type === "phase") appendLog({ kind: "phase", content: `${event.phase ?? ""} ${typeof event.data === "string" ? event.data : ""}`.trim() })
      else if (type === "plan") appendLog({ kind: "plan", content: JSON.stringify((event as { entries?: unknown }).entries ?? event) })
      else if (type === "tool-update") appendLog({ kind: "tool", content: JSON.stringify((event as { update?: unknown }).update ?? event) })
      else if (type === "usage") {
        const u = JSON.stringify(event.usage ?? event)
        setUsage(u)
        appendLog({ kind: "usage", content: u })
      } else if (type === "error") appendLog({ kind: "error", content: event.message ?? "run error" })
      else if (type === "end") {
        if (event.sessionId) { sessionRef.current = event.sessionId; setSessionId(event.sessionId) }
        runningRef.current = false
        setRunning(false)
        void refreshSummaries()
        const next = queueRef.current[0]
        if (next) {
          setQueueBoth(queueRef.current.slice(1))
          void send(next)
        }
      }
    })
    const offPerm = window.api.backend.onPermissionRequest((req) => setPermission(req))
    return () => { offEvent(); offPerm() }
  }, [appendLog, refreshSummaries, send])

  const refreshMention = useCallback(async (value: string, caret: number) => {
    const found = findMentionQuery(value, caret)
    if (!found) { setMention(null); return }
    if (workspace && filesWorkspaceRef.current !== workspace) {
      filesWorkspaceRef.current = workspace
      try { filesCacheRef.current = (await window.api.workspace.files(workspace)).map((f) => f.path) } catch { filesCacheRef.current = [] }
    }
    setMention({ ...found, files: filterMentionFiles(filesCacheRef.current, found.query), index: 0 })
  }, [workspace])

  const pickMention = (path: string) => {
    if (!mention) return
    const caret = textareaRef.current?.selectionStart ?? draft.length
    const out = applyMention(draft, mention.start, caret, path)
    setDraft(out.text)
    setMention(null)
    requestAnimationFrame(() => {
      const el = textareaRef.current
      if (el) { el.focus(); el.setSelectionRange(out.caret, out.caret) }
    })
  }

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const images = Array.from(e.clipboardData.items).filter((item) => item.type.startsWith("image/"))
    if (!images.length) return
    e.preventDefault()
    for (const item of images) {
      const file = item.getAsFile()
      if (!file) continue
      const reader = new FileReader()
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setAttachments((current) => [...current, { name: file.name || "pasted-image.png", dataUrl: reader.result as string }])
        }
      }
      reader.readAsDataURL(file)
    }
    notify({ kind: "info", title: "Image attached — not sent", body: "grok-local ACP accepts text prompts today, so pasted images are held in the composer only." })
  }

  const submit = () => {
    const prompt = draft.trim()
    if (!prompt) return
    if (attachments.length) {
      notify({ kind: "info", title: "Images not sent", body: "This run is text-only: grok-local ACP has no image prompt support yet. Attachments stay in the composer." })
    }
    setDraft("")
    setMention(null)
    if (runningRef.current) {
      setQueueBoth([...queueRef.current, prompt])
      notify({ kind: "info", title: "Queued", body: "Will send when the current run finishes." })
    } else void send(prompt)
  }

  const openThread = async (id: string) => {
    const t = await window.api.conversations.get(id)
    if (t) {
      setThread(t)
      threadRef.current = t
      sessionRef.current = t.sessionId || ""
      if (t.workspace) setWorkspace(t.workspace)
      setLiveBoth(t.messages.map((m) => ({ role: m.role, id: m.id, createdAt: m.createdAt, logs: m.logs.map((l) => ({ kind: l.kind, content: l.content })) })))
    }
  }

  const newChat = () => {
    setThread(null)
    threadRef.current = null
    sessionRef.current = ""
    setLiveBoth([])
    setSessionId("")
    setUsage("")
  }

  const transcript = live
  const virtualizer = useVirtualizer({
    count: transcript.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 120,
    overscan: 4,
  })

  return (
    <div className="agents-grid">
      <aside className="agents-sessions">
        <HStack gap={2} align="center">
          <Heading level={2}>Sessions</Heading>
          <Button label="New chat" size="sm" onClick={newChat} />
        </HStack>
        <VStack gap={1}>
          {summaries.length === 0 ? <Text type="supporting">No saved sessions</Text> :
            summaries.slice(0, 40).map((s) => (
              <button key={s.id} className={`side-item${thread?.id === s.id ? " side-item-active" : ""}`} onClick={() => void openThread(s.id)}>
                <Text>{s.title || "Untitled"}</Text>{" "}
                <span style={{ whiteSpace: "nowrap" }}><Text type="supporting">{s.messageCount} msgs</Text></span>
              </button>
            ))}
        </VStack>
      </aside>

      <section className="agents-main">
        <div className="agents-scroll" ref={scrollRef}>
          <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
            {virtualizer.getVirtualItems().map((vi) => {
              const msg = transcript[vi.index]
              return (
                <div key={vi.index} data-index={vi.index} ref={virtualizer.measureElement}
                  style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${vi.start}px)`, padding: "6px 16px", boxSizing: "border-box" }}>
                  <Text weight="semibold">{msg.role === "user" ? "You" : "Agent"}</Text>
                  <VStack gap={2}>
                    {msg.logs.map((log, i) => <LogCard key={i} log={log} />)}
                  </VStack>
                </div>
              )
            })}
          </div>
          {transcript.length === 0 ? (
            <div className="agents-empty">
              <VStack gap={2}>
                <Heading level={2}>No run yet</Heading>
                <Text type="supporting">Start a run — ACP streaming, plan/tool/usage cards, permission prompts inline.</Text>
                <Text type="supporting">Pick a saved session on the left, or type below to start a new one.</Text>
              </VStack>
            </div>
          ) : null}
        </div>

        {permission ? (
          <Card padding={3} variant="yellow">
            <VStack gap={2}>
              <Text weight="semibold">Permission requested{permission.title ? `: ${permission.title}` : ""}</Text>
              <HStack gap={2}>
                {permission.options.map((o) => (
                  <Button key={o.optionId ?? o.name} label={o.name ?? o.optionId ?? "Allow"}
                    onClick={() => {
                      if (o.optionId) void window.api.backend.respondPermission(permission.requestId, { outcome: "selected", optionId: o.optionId })
                      setPermission(null)
                    }} />
                ))}
                <Button label="Deny" variant="destructive"
                  onClick={() => { void window.api.backend.respondPermission(permission.requestId, { outcome: "cancelled" }); setPermission(null) }} />
              </HStack>
            </VStack>
          </Card>
        ) : null}

        <div className="composer">
          <textarea
            ref={textareaRef}
            className="composer-input"
            placeholder="Ask grok-local… (Enter to send, Shift+Enter for newline, @ for files)"
            value={draft}
            rows={3}
            onChange={(e) => { setDraft(e.target.value); void refreshMention(e.target.value, e.target.selectionStart ?? e.target.value.length) }}
            onPaste={onPaste}
            onKeyDown={(e) => {
              if (mention && mention.files.length) {
                if (e.key === "ArrowDown") { e.preventDefault(); setMention({ ...mention, index: (mention.index + 1) % mention.files.length }); return }
                if (e.key === "ArrowUp") { e.preventDefault(); setMention({ ...mention, index: (mention.index - 1 + mention.files.length) % mention.files.length }); return }
                if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pickMention(mention.files[mention.index] ?? mention.files[0]); return }
                if (e.key === "Escape") { e.preventDefault(); setMention(null); return }
              }
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit() }
            }}
          />
          {mention && mention.files.length ? (
            <div className="mention-list" role="listbox" aria-label="Workspace files">
              {mention.files.map((f, i) => (
                <button key={f} className={`mention-item${i === mention.index ? " mention-item-active" : ""}`} onMouseDown={(e) => { e.preventDefault(); pickMention(f) }}>
                  <Text>@{f}</Text>
                </button>
              ))}
            </div>
          ) : null}
          {attachments.length ? (
            <div className="attach-row">
              {attachments.map((a, i) => (
                <span key={i} className="attach-chip">
                  <img src={a.dataUrl} alt="" width={20} height={20} />
                  <Text type="supporting">{a.name} · not sent</Text>
                  <button aria-label={`Remove ${a.name}`} onClick={() => setAttachments(attachments.filter((_, j) => j !== i))}>×</button>
                </span>
              ))}
              <Text type="supporting">Images are held locally only — grok-local ACP accepts text prompts today.</Text>
            </div>
          ) : null}
          <HStack gap={2} align="center">
            <select className="composer-select" aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)}>
              {models.length === 0 ? <option value="">default</option> : models.map((m) => {
                const info = modelInfo.get(m)
                const ctx = info?.contextLength ? ` · ${info.contextLength >= 1000 ? `${Math.round(info.contextLength / 1000)}k` : info.contextLength} ctx` : ""
                return <option key={m} value={m}>{`${m}${info?.loaded ? " ● loaded" : ""}${ctx}`}</option>
              })}
            </select>
            {queue.length > 0 ? <Text type="supporting">{queue.length} queued</Text> : null}
            {running ? <Button label="Stop" icon={<Square size={14} />} variant="destructive" onClick={() => void window.api.backend.cancel(currentRunRef.current || undefined)} /> : null}
            <Button label={running ? "Queue" : "Send"} icon={<Send size={14} />} variant="primary" onClick={submit} />
          </HStack>
        </div>
      </section>

      <aside className="agents-inspector">
        <Heading level={2}>Context</Heading>
        <VStack gap={2}>
          <Text type="supporting">Workspace</Text>
          <Text>{workspace || "—"}</Text>
          <Text type="supporting">Session</Text>
          <Text>{sessionId || thread?.sessionId || "—"}</Text>
          <Text type="supporting">Model</Text>
          <Text>{model || "default"}</Text>
          <Text type="supporting">Last usage</Text>
          <Text>{usage || "—"}</Text>
          <Text type="supporting">State</Text>
          <Text>{running ? "Running (ACP)" : "Idle"}</Text>
        </VStack>
      </aside>
    </div>
  )
}
