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
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { marked } from "marked"
import DOMPurify from "dompurify"
import { VStack } from "@astryxdesign/core/VStack"
import { HStack } from "@astryxdesign/core/HStack"
import { Heading } from "@astryxdesign/core/Heading"
import { Text } from "@astryxdesign/core/Text"
import { Card } from "@astryxdesign/core/Card"
import { Button } from "@astryxdesign/core/Button"
import { Check, CheckCircle2, ChevronDown, ChevronRight, Circle, CircleDot, Copy, PanelRight, Send, Square, X } from "lucide-react"
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList"
import { StatusDot } from "@astryxdesign/core/StatusDot"
import { TextInput } from "@astryxdesign/core/TextInput"
import { notify, useShell, type WorkDetails } from "./store"
import { needsRichRendering, RICH_SANITIZE_OPTIONS } from "./rich-content"
import { cleanSessionTitle, firstLinePreview, formatUsage, parsePlanEntries, parseUsage, summarizeToolUpdate } from "./transcript-events"
import { middleTruncate, relativeTime } from "./status-format"
import { buildThreadFromLive } from "./thread-persist"
import { groupTranscript, groupClosedTitle, groupRunningTitle, formatTurnDuration } from "./transcript-groups"
import { createLogCoalescer, type LogCoalescer } from "./stream-coalesce"
import { contextPressure } from "./context-pressure"
import { createDoubleEscapeDetector } from "./double-escape"
import { isSessionUnread, markSessionRead, seedReadMarks, type ReadMarks } from "./session-read-state"
import { activeWorkspaceProject } from "./project-select"
import { shouldStickToBottom, composerHeightFor } from "./chat-layout"
import { groupSessionsByDay } from "./session-groups"
import { applyMention, filterMentionFiles, findMentionQuery, type MentionQuery } from "./composer-mentions"

type BackendEvent = Parameters<Parameters<typeof window.api.backend.onEvent>[0]>[0]
type PermissionRequest = Parameters<Parameters<typeof window.api.backend.onPermissionRequest>[0]>[0]
type Thread = Awaited<ReturnType<typeof window.api.conversations.get>>
type Summary = Awaited<ReturnType<typeof window.api.conversations.summaries>>[number]

type LogEntry = {
  kind: "text" | "thought" | "error" | "phase" | "plan" | "tool" | "usage"
  content: string
  /** Consecutive identical tool calls aggregate into one counted row. */
  repeat?: number
}
type LiveMsg = { role: "user" | "assistant"; logs: LogEntry[]; id?: string; createdAt?: number; durationMs?: number }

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
            DOMPurify.sanitize(html, RICH_SANITIZE_OPTIONS),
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

function prettyJson(content: string): string {
  try {
    return JSON.stringify(JSON.parse(content), null, 2)
  } catch {
    return content
  }
}

function PlanIcon({ status }: { status: string }) {
  if (status === "completed") return <CheckCircle2 size={14} />
  if (status === "in_progress" || status === "inProgress") return <CircleDot size={14} />
  return <Circle size={14} />
}

function LogCard({ log }: { log: LogEntry }) {
  if (log.kind === "text") return <Markdown source={log.content} />
  if (log.kind === "thought") {
    const preview = firstLinePreview(log.content)
    return (
      <details className="log-details">
        <summary>{preview ? `Thinking — ${preview}` : "Thinking"}</summary>
        <Text type="supporting">{log.content}</Text>
      </details>
    )
  }
  if (log.kind === "plan") {
    const entries = parsePlanEntries(log.content)
    if (entries) {
      return (
        <Card padding={3} variant="blue">
          <VStack gap={1}>
            <Text weight="semibold">Plan</Text>
            {entries.map((e, i) => (
              <HStack key={i} gap={2} align="center">
                <PlanIcon status={e.status} />
                <Text>{e.content}</Text>
              </HStack>
            ))}
          </VStack>
        </Card>
      )
    }
    return (
      <details className="log-details">
        <summary>Plan</summary>
        <pre className="log-pre">{prettyJson(log.content)}</pre>
      </details>
    )
  }
  if (log.kind === "tool") {
    const sum = summarizeToolUpdate(log.content)
    const summary = sum
      ? `${sum.name}${sum.target ? ` — ${sum.target}` : ""}${sum.status ? ` · ${sum.status}` : ""}${(log.repeat ?? 1) > 1 ? ` ×${log.repeat}` : ""}`
      : firstLinePreview(log.content, 80) || "Tool call"
    return (
      <details className="log-details">
        <summary>{summary}</summary>
        <pre className="log-pre">{prettyJson(log.content)}</pre>
      </details>
    )
  }
  if (log.kind === "usage") {
    const info = parseUsage(log.content)
    if (info) {
      return (
        <div className="usage-footer">
          <Text type="supporting">{formatUsage(info)}</Text>
        </div>
      )
    }
    return (
      <details className="log-details">
        <summary>Usage details</summary>
        <pre className="log-pre">{prettyJson(log.content)}</pre>
      </details>
    )
  }
  if (log.kind === "error")
    return (
      <Card padding={3} variant="red">
        <Text weight="semibold">Error</Text> <Text>{log.content}</Text>
      </Card>
    )
  return <Text type="supporting">{log.content}</Text>
}

/**
 * One append into the live transcript, as a pure transform so the
 * frame coalescer can apply a whole batch in a single state write:
 * text/thought chunks concatenate onto the previous entry of the
 * same kind; consecutive identical tool calls aggregate into one
 * counted row.
 */
function applyLogAppend(msgs: LiveMsg[], log: LogEntry): LiveMsg[] {
  const next = [...msgs]
  const last = next[next.length - 1]
  if (!last || last.role !== "assistant") return msgs
  const logs = [...last.logs]
  const prev = logs[logs.length - 1]
  if (prev && prev.kind === log.kind && (log.kind === "text" || log.kind === "thought")) {
    logs[logs.length - 1] = { kind: log.kind, content: prev.content + log.content }
  } else if (prev && log.kind === "tool" && prev.kind === "tool") {
    const a = summarizeToolUpdate(prev.content)
    const b = summarizeToolUpdate(log.content)
    if (a && b && a.name === b.name && a.target === b.target) {
      logs[logs.length - 1] = { ...prev, repeat: (prev.repeat ?? 1) + 1 }
    } else logs.push(log)
  } else logs.push(log)
  next[next.length - 1] = { ...last, logs }
  return next
}

/**
 * AssistantBody — DSH reading model (study patterns P1/P2): the
 * turn's reasoning + tool calls fold into process groups with
 * generated activity summaries; replies, plans, usage and errors
 * stand alone; a finished turn closes with a footer line. Failed
 * turns never fold (P2).
 */
function AssistantBody({ msg, msgKey, live, workDetails, groupOpen, onToggleGroup }: {
  msg: LiveMsg
  msgKey: string
  live: boolean
  workDetails: WorkDetails
  groupOpen: Record<string, boolean>
  onToggleGroup: (key: string, open: boolean) => void
}) {
  const segments = groupTranscript(msg.logs, live)
  const failed = msg.logs.some((l) => l.kind === "error")
  let usageDuration: number | undefined
  for (const l of msg.logs) {
    if (l.kind !== "usage") continue
    const u = parseUsage(l.content)
    if (u?.durationMs) { usageDuration = u.durationMs; break }
  }
  const duration = msg.durationMs ?? usageDuration
  const lastGroupIndex = segments.reduce((acc, s, i) => (s.type === "group" ? i : acc), -1)
  return (
    <>
      {segments.map((seg, i) => {
        if (seg.type !== "group") return <LogCard key={i} log={seg.log} />
        const key = `${msgKey}:g${i}`
        const open = groupOpen[key] ?? (live
          ? i === lastGroupIndex || workDetails === "detailed"
          : failed || seg.failed || workDetails === "detailed")
        const title = seg.closed ? groupClosedTitle(seg) : groupRunningTitle(seg)
        return (
          <div key={i} className="process-group">
            <button type="button" className="process-group-header" aria-expanded={open} onClick={() => onToggleGroup(key, !open)}>
              {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              <span className="process-group-title">{title}</span>
              {!seg.closed ? <span className="process-live-dot" aria-hidden="true" /> : null}
            </button>
            {open ? (
              <div className="process-group-body">
                {seg.logs.map((l, j) => <LogCard key={j} log={l} />)}
              </div>
            ) : null}
          </div>
        )
      })}
      {!live && (failed || duration !== undefined) ? (
        <Text type="supporting" className="turn-footer">
          {failed
            ? duration !== undefined ? `Failed after ${formatTurnDuration(duration)}` : "Failed"
            : `Completed in ${formatTurnDuration(duration ?? 0)}`}
        </Text>
      ) : null}
    </>
  )
}

/** Hover action on a turn: copy its plain text. Fades in on hover
 *  (or keyboard focus) so the reading surface stays clean. */
function CopyTurnButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="turn-copy-btn"
      aria-label={copied ? "Copied" : "Copy message"}
      title={copied ? "Copied" : "Copy message"}
      onClick={() => {
        void navigator.clipboard?.writeText(text).catch(() => {})
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1200)
      }}
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  )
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
  const [sessionQuery, setSessionQuery] = useState("")
  const [readMarks, setReadMarks] = useState<ReadMarks>({})
  const marksReadyRef = useRef(false)
  const marksSeededRef = useRef(false)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const inspectorRef = useRef(false)
  // The context inspector is a side detail, not a permanent third
  // column (teardown C12): closed by default, and the user's choice
  // persists across launches like Work details and read marks.
  const applyInspector = (open: boolean) => {
    inspectorRef.current = open
    setInspectorOpen(open)
    void window.api.store.set("ui.inspectorOpen", open)
  }
  useEffect(() => {
    let dead = false
    void window.api.store.get("ui.inspectorOpen").then((v) => {
      if (!dead && typeof v === "boolean") {
        inspectorRef.current = v
        setInspectorOpen(v)
      }
    })
    return () => { dead = true }
  }, [])
  const workDetails = useShell((s) => s.workDetails)
  const setWorkDetails = useShell((s) => s.setWorkDetails)
  const [groupOpen, setGroupOpen] = useState<Record<string, boolean>>({})
  const toggleGroup = useCallback((key: string, open: boolean) => {
    setGroupOpen((prev) => ({ ...prev, [key]: open }))
  }, [])
  const [nowTick, setNowTick] = useState(() => Date.now())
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
  const stickRef = useRef(true)
  const runStartRef = useRef(0)
  const escDetectorRef = useRef<((now: number) => boolean) | null>(null)
  if (!escDetectorRef.current) escDetectorRef.current = createDoubleEscapeDetector(500)

  const setLiveBoth = (msgs: LiveMsg[]) => { liveRef.current = msgs; setLive(msgs) }
  const setQueueBoth = (q: string[]) => { queueRef.current = q; setQueue(q) }

  // Frame-coalesced publication for streaming chunks (P5): ACP can
  // deliver many chunks per frame; the transcript state should move
  // once per frame, not once per chunk. Structural updates bypass
  // the buffer or flush it first (see the end/error/persist paths).
  const coalescerRef = useRef<LogCoalescer<LogEntry> | null>(null)
  if (!coalescerRef.current) {
    coalescerRef.current = createLogCoalescer<LogEntry>(
      (items) => {
        let msgs = liveRef.current
        for (const item of items) msgs = applyLogAppend(msgs, item)
        if (msgs !== liveRef.current) setLiveBoth(msgs)
      },
      (cb) => {
        const id = requestAnimationFrame(() => cb())
        return () => cancelAnimationFrame(id)
      },
    )
  }
  const streamAppend = useCallback((log: LogEntry) => {
    coalescerRef.current?.push(log)
  }, [])

  const refreshSummaries = useCallback(async () => {
    try { setSummaries(await window.api.conversations.summaries()) } catch { /* best effort */ }
  }, [])

  // Reading reminders (P10): per-session acknowledged watermarks,
  // persisted in the UI store; first run seeds everything read.
  useEffect(() => {
    window.api.store.get<ReadMarks>("ui.readMarks").then((m) => {
      if (m && typeof m === "object") setReadMarks(m)
      marksReadyRef.current = true
    }).catch(() => { marksReadyRef.current = true })
  }, [])
  const acknowledge = useCallback((id: string, updatedAt: number) => {
    setReadMarks((prev) => {
      const next = markSessionRead(prev, id, updatedAt)
      if (next !== prev) void window.api.store.set("ui.readMarks", next).catch(() => {})
      return next
    })
  }, [])
  useEffect(() => {
    if (!marksReadyRef.current || summaries.length === 0) return
    if (!marksSeededRef.current) {
      marksSeededRef.current = true
      setReadMarks((prev) => {
        if (Object.keys(prev).length > 0) return prev
        const seeded = seedReadMarks(summaries)
        void window.api.store.set("ui.readMarks", seeded).catch(() => {})
        return seeded
      })
      return
    }
    if (thread) {
      const s = summaries.find((x) => x.id === thread.id)
      if (s) acknowledge(s.id, s.updatedAt)
    }
  }, [summaries, thread, acknowledge])

  useEffect(() => {
    void refreshSummaries()
    window.api.backend.models().then((c) => {
      setModels(c.models)
      // Loaded state is display-only: the picker never loads/unloads.
      setModelInfo(new Map((c.details ?? []).map((d) => [d.id, { loaded: d.loaded, contextLength: d.contextLength }])))
      if (c.defaultModel) setModel(c.defaultModel)
    }).catch(() => {})
  }, [refreshSummaries])

  const setActiveRunLabel = useShell((s) => s.setActiveRunLabel)
  const shellProjects = useShell((s) => s.projects)
  const shellActiveId = useShell((s) => s.activeProjectId)
  useEffect(() => {
    const active = activeWorkspaceProject(shellProjects, shellActiveId)
    if (active) setWorkspace(active.path)
  }, [shellProjects, shellActiveId])

  // One-second ticker driving the live tail indicator's elapsed
  // clock (P4); only runs while a run is live.
  useEffect(() => {
    if (!running) return
    const t = window.setInterval(() => setNowTick(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [running])

  // Feed the status bar's live run indicator (UX-1 store field).
  useEffect(() => {
    setActiveRunLabel(running ? (thread ? cleanSessionTitle(thread.title) : "New session") : null)
  }, [running, thread, setActiveRunLabel])
  useEffect(() => () => setActiveRunLabel(null), [setActiveRunLabel])

  // Cmd+. toggles the context inspector (UX redesign keyboard rule).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === ".") {
        e.preventDefault()
        applyInspector(!inspectorRef.current)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // Stick-to-bottom (teardown C13): streaming follows only while
  // the reader is at the bottom; scrolling away releases the view
  // until they return or send. Opening a thread starts at the
  // latest turn, like every chat app.
  const onTranscriptScroll = () => {
    const el = scrollRef.current
    if (el) stickRef.current = shouldStickToBottom({ scrollTop: el.scrollTop, clientHeight: el.clientHeight, scrollHeight: el.scrollHeight })
  }
  useEffect(() => {
    if (!stickRef.current) return
    const raf = requestAnimationFrame(() => {
      const el = scrollRef.current
      if (el && stickRef.current) el.scrollTop = el.scrollHeight
    })
    return () => cancelAnimationFrame(raf)
  }, [live, nowTick])

  // Composer auto-grow (teardown C8): one line at rest, growing
  // with the draft to a capped height — no drag grip, no fixed
  // three-line box.
  useLayoutEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${composerHeightFor(el.scrollHeight)}px`
  }, [draft])

  const appendLog = useCallback((log: LogEntry) => {
    setLiveBoth(applyLogAppend(liveRef.current, log))
  }, [])

  // Persist the finished run into the shared conversation store so it
  // appears in the sessions browser (same store the Solid UI uses).
  const persistRun = useCallback(async () => {
    if (!workspace) return
    // The saved thread must include every streamed chunk (P5).
    coalescerRef.current?.flushNow()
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
    stickRef.current = true
    runningRef.current = true
    setRunning(true)
    runStartRef.current = Date.now()
    setLiveBoth([...liveRef.current, { role: "user", logs: [{ kind: "text", content: prompt }] }, { role: "assistant", logs: [] }])
    try {
      await window.api.backend.run({ prompt, cwd: workspace, threadId: threadRef.current?.id, model: model || undefined, transport: "acp" })
    } catch (e) {
      coalescerRef.current?.flushNow()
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
      if (type === "text" && typeof event.data === "string") streamAppend({ kind: "text", content: event.data })
      else if (type === "thought" && typeof event.data === "string") streamAppend({ kind: "thought", content: event.data })
      else if (type === "phase") streamAppend({ kind: "phase", content: `${event.phase ?? ""} ${typeof event.data === "string" ? event.data : ""}`.trim() })
      else if (type === "plan") streamAppend({ kind: "plan", content: JSON.stringify((event as { entries?: unknown }).entries ?? event) })
      else if (type === "tool-update") streamAppend({ kind: "tool", content: JSON.stringify((event as { update?: unknown }).update ?? event) })
      else if (type === "usage") {
        const u = JSON.stringify(event.usage ?? event)
        setUsage(u)
        appendLog({ kind: "usage", content: u })
      } else if (type === "error") appendLog({ kind: "error", content: event.message ?? "run error" })
      else if (type === "end") {
        // Everything streamed must be in state before the turn
        // footer stamps and the queue drains (P5 ordering rule).
        coalescerRef.current?.flushNow()
        if (event.sessionId) { sessionRef.current = event.sessionId; setSessionId(event.sessionId) }
        runningRef.current = false
        setRunning(false)
        if (runStartRef.current > 0) {
          const dur = Date.now() - runStartRef.current
          runStartRef.current = 0
          setLiveBoth(liveRef.current.map((m, i, arr) => (i === arr.length - 1 && m.role === "assistant" && m.durationMs === undefined ? { ...m, durationMs: dur } : m)))
        }
        void refreshSummaries()
        const next = queueRef.current[0]
        if (next) {
          setQueueBoth(queueRef.current.slice(1))
          void send(next)
        }
      }
    })
    const offPerm = window.api.backend.onPermissionRequest((req) => setPermission(req))
    return () => { offEvent(); offPerm(); coalescerRef.current?.cancelPending() }
  }, [appendLog, streamAppend, refreshSummaries, send])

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
    notify({ kind: "info", title: "Image attached — not sent", body: "grok-local accepts text prompts today, so pasted images are held in the composer only." })
  }

  const dispatchPrompt = (prompt: string) => {
    if (runningRef.current) {
      setQueueBoth([...queueRef.current, prompt])
      notify({ kind: "info", title: "Queued", body: "Will send when the current session finishes." })
    } else void send(prompt)
  }

  const submit = () => {
    const prompt = draft.trim()
    if (!prompt) return
    if (attachments.length) {
      notify({ kind: "info", title: "Images not sent", body: "This run is text-only: grok-local accepts text prompts today. Attachments stay in the composer." })
    }
    setDraft("")
    setMention(null)
    dispatchPrompt(prompt)
  }

  const openThread = async (id: string) => {
    const t = await window.api.conversations.get(id)
    if (t) {
      setThread(t)
      threadRef.current = t
      sessionRef.current = t.sessionId || ""
      if (t.workspace) setWorkspace(t.workspace)
      setLiveBoth(t.messages.map((m) => ({ role: m.role, id: m.id, createdAt: m.createdAt, logs: m.logs.map((l) => ({ kind: l.kind, content: l.content })) })))
      stickRef.current = true
      acknowledge(t.id, t.updatedAt)
    }
  }

  const newChat = () => {
    stickRef.current = true
    setThread(null)
    threadRef.current = null
    sessionRef.current = ""
    setLiveBoth([])
    setSessionId("")
    setUsage("")
  }

  // Palette / menu "New chat" arrives via the shell store nonce (UX-1).
  const newChatNonce = useShell((s) => s.newChatNonce)
  const firstChatNonce = useRef(newChatNonce)
  useEffect(() => {
    if (newChatNonce !== firstChatNonce.current) {
      firstChatNonce.current = newChatNonce
      newChat()
    }
  }, [newChatNonce])

  const filteredSummaries = useMemo(() => {
    const q = sessionQuery.trim().toLowerCase()
    const base = summaries.slice(0, 40)
    if (!q) return base
    return base.filter(
      (x) =>
        cleanSessionTitle(x.title).toLowerCase().includes(q) ||
        (x.workspace ?? "").toLowerCase().includes(q) ||
        (x.preview ?? "").toLowerCase().includes(q) ||
        (x.model ?? "").toLowerCase().includes(q),
    )
  }, [summaries, sessionQuery])
  const sessionGroups = useMemo(() => groupSessionsByDay(filteredSummaries, Date.now()), [filteredSummaries])
  const usageInfo = useMemo(() => (usage ? parseUsage(usage) : null), [usage])
  // Context pressure (P8): last measured prompt vs the selected
  // model's window — null (meter hidden) when either is unknown.
  const pressure = useMemo(
    () => contextPressure(usageInfo, model ? modelInfo.get(model)?.contextLength : undefined),
    [usageInfo, model, modelInfo],
  )

  const transcript = live
  const virtualizer = useVirtualizer({
    count: transcript.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 120,
    overscan: 4,
  })

  return (
    <div className={inspectorOpen ? "agents-grid" : "agents-grid agents-grid-noinspector"}>
      <aside className="agents-sessions">
        <VStack gap={3}>
          <Text weight="semibold" className="sessions-heading">Sessions</Text>
          <div className="new-chat-wrap">
            <Button label="New chat" variant="secondary" onClick={newChat} />
          </div>
          <TextInput type="search" label="Search sessions" value={sessionQuery} onChange={setSessionQuery} />
          {filteredSummaries.length === 0 ? (
            summaries.length === 0 ? (
              <div className="sessions-empty">
                <Text weight="semibold">No conversations yet</Text>
                <Text type="supporting">Start a chat and it will show up here, ready to pick up where you left off.</Text>
                <Button label="Start a chat" variant="primary" size="sm" onClick={newChat} />
              </div>
            ) : (
              <div className="sessions-empty">
                <Text type="supporting">No sessions match &ldquo;{sessionQuery.trim()}&rdquo;.</Text>
                <Button label="Clear search" variant="secondary" size="sm" onClick={() => setSessionQuery("")} />
              </div>
            )
          ) : (
            <VStack gap={3}>
              {sessionGroups.map((group) => (
                <VStack key={group.key} gap={1}>
                  <Text type="supporting" className="session-group-label">{group.label}</Text>
                  {group.items.map((x) => {
                    const isLive = running && thread?.id === x.id
                    const unread = isSessionUnread(x, readMarks, thread?.id ?? null)
                    const project = x.workspace ? x.workspace.split("/").filter(Boolean).pop() : ""
                    return (
                      <button key={x.id} className={`side-item session-row${thread?.id === x.id ? " side-item-active" : ""}`} onClick={() => void openThread(x.id)}>
                        <span className="session-title-row">
                          {unread ? <span className="unread-dot" aria-label="Unread updates" /> : null}
                          {x.lastRunFailed ? <span className="session-failed-dot" aria-label="Last run failed" /> : null}
                          <span className={`session-title${unread ? " session-title-unread" : ""}`}>{cleanSessionTitle(x.title)}</span>
                        </span>
                        {x.preview ? <span className="session-preview">{x.preview}</span> : null}
                        <span className="session-meta">
                          {isLive ? (
                            <>
                              <StatusDot variant="success" label="Running" /> Running ·{" "}
                            </>
                          ) : null}
                          {x.lastRunFailed ? <span className="session-failed">Failed · </span> : null}
                          {relativeTime(x.updatedAt)} · {x.messageCount} msgs{project ? ` · ${project}` : ""}
                          {x.model ? (
                            <>
                              {" · "}
                              <span className="session-chip">{x.model}</span>
                            </>
                          ) : null}
                        </span>
                      </button>
                    )
                  })}
                </VStack>
              ))}
            </VStack>
          )}
        </VStack>
      </aside>

      <section className="agents-main">
        <div className="agents-toolbar">
          <Text className="toolbar-title">{thread ? cleanSessionTitle(thread.title) : "New session"}</Text>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <label className="work-details-label" title="Work details">
              <select className="composer-select" aria-label="Work details" value={workDetails} onChange={(e) => setWorkDetails(e.target.value as WorkDetails)}>
                <option value="standard">Standard</option>
                <option value="detailed">Detailed</option>
              </select>
            </label>
            <button
              className="icon-btn"
              aria-label="Toggle context panel (Cmd+.)"
              title="Context panel (Cmd+.)"
              onClick={() => applyInspector(!inspectorRef.current)}
            >
              <PanelRight size={16} />
            </button>
          </div>
        </div>
        <div className="agents-scroll" ref={scrollRef} onScroll={onTranscriptScroll}>
          <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
            {virtualizer.getVirtualItems().map((vi) => {
              const msg = transcript[vi.index]
              const copyText = msg.logs.filter((l) => l.kind === "text").map((l) => l.content).join("\n\n").trim()
              return (
                <div key={vi.index} data-index={vi.index} ref={virtualizer.measureElement} className="turn-item"
                  aria-label={msg.role === "user" ? "Your message" : "Agent reply"}
                  style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${vi.start}px)`, padding: "16px max(16px, calc(50% - 400px)) 14px", boxSizing: "border-box" }}>
                  {msg.role === "user" ? (
                    <div className="turn-user">
                      <div className="msg-user">
                        <VStack gap={1}>
                          {msg.logs.map((log, i) => <LogCard key={i} log={log} />)}
                        </VStack>
                      </div>
                    </div>
                  ) : (
                    <div className="turn-agent">
                      <VStack gap={2}>
                        <AssistantBody
                          msg={msg}
                          msgKey={msg.id ?? `m${vi.index}`}
                          live={running && vi.index === transcript.length - 1}
                          workDetails={workDetails}
                          groupOpen={groupOpen}
                          onToggleGroup={toggleGroup}
                        />
                      </VStack>
                    </div>
                  )}
                  {copyText ? <CopyTurnButton text={copyText} /> : null}
                </div>
              )
            })}
          </div>
          {running && transcript.length > 0 ? (
            <div className="turn-live" role="status">
              <span className="turn-live-dot" aria-hidden="true" />
              <span>Working · {formatTurnDuration(Math.max(0, nowTick - runStartRef.current))}</span>
            </div>
          ) : null}
          {transcript.length === 0 ? (
            <div className="agents-empty">
              <VStack gap={3}>
                <Heading level={2}>What should we work on?</Heading>
                <Text type="supporting">
                  {workspace
                    ? `Working in ${workspace.split("/").filter(Boolean).pop() ?? workspace}. Ask for a change, an explanation, or a review — or pick a saved session on the left.`
                    : "Pick a project on the left, then ask for a change, an explanation, or a review."}
                </Text>
                <div className="empty-actions">
                  <HStack gap={2}>
                    <Button label="Explain this codebase" size="sm" onClick={() => dispatchPrompt("Explain this codebase: what it does, how it is structured, and where the important pieces live.")} />
                    <Button label="Find and fix a bug" size="sm" onClick={() => dispatchPrompt("Look for the most likely bug in this codebase, explain what causes it, and fix it.")} />
                    <Button label="Review my uncommitted changes" size="sm" onClick={() => dispatchPrompt("Review my uncommitted changes and tell me what needs attention before committing.")} />
                  </HStack>
                </div>
              </VStack>
            </div>
          ) : null}
        </div>

        <div className="composer-zone">
          <div className="composer-column">
        {permission ? (
          <Card padding={3} variant="yellow">
            <VStack gap={2}>
              {(() => {
                // The request already carries the tool call it is
                // asking about (P7): name that call, not just the
                // generic prompt, so the decision is about something
                // concrete.
                const tool = permission.toolCall ? summarizeToolUpdate(JSON.stringify(permission.toolCall)) : null
                return (
                  <>
                    <Text weight="semibold">
                      {tool
                        ? `Allow ${tool.name}${tool.target ? ` — ${tool.target}` : ""}?`
                        : `Permission requested${permission.title ? `: ${permission.title}` : ""}`}
                    </Text>
                    <Text type="supporting">
                      The agent is paused until you answer.
                      {tool && permission.title ? ` ${permission.title}` : ""}
                    </Text>
                  </>
                )
              })()}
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

          {queue.length > 0 ? (
            <div className="queue-chips" aria-label="Queued prompts">
              {queue.map((q, i) => (
                <span key={i} className="queue-chip">
                  <span className="queue-chip-text">{q}</span>
                  <button
                    aria-label="Remove queued prompt"
                    onClick={() => setQueueBoth(queueRef.current.filter((_, j) => j !== i))}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : null}
          <div className="composer-card">
          <textarea
            ref={textareaRef}
            className="composer-input chat-composer-input"
            placeholder="Ask grok-local…"
            value={draft}
            rows={1}
            onChange={(e) => { setDraft(e.target.value); void refreshMention(e.target.value, e.target.selectionStart ?? e.target.value.length) }}
            onPaste={onPaste}
            onKeyDown={(e) => {
              if (mention && mention.files.length) {
                if (e.key === "ArrowDown") { e.preventDefault(); setMention({ ...mention, index: (mention.index + 1) % mention.files.length }); return }
                if (e.key === "ArrowUp") { e.preventDefault(); setMention({ ...mention, index: (mention.index - 1 + mention.files.length) % mention.files.length }); return }
                if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pickMention(mention.files[mention.index] ?? mention.files[0]); return }
                if (e.key === "Escape") { e.preventDefault(); setMention(null); return }
              }
              if (e.key === "Escape" && runningRef.current) {
                // Double-Escape stops the run (P16): one Esc is a
                // no-op here (the mention list consumes its own), two
                // within 500 ms cancel — deliberate, never accidental.
                e.preventDefault()
                if (escDetectorRef.current?.(Date.now())) {
                  void window.api.backend.cancel(currentRunRef.current || undefined)
                }
                return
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
              <Text type="supporting">Images are held locally only — grok-local accepts text prompts today.</Text>
            </div>
          ) : null}
          <div className="composer-controls">
            <select className="composer-select chat-model-select" aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)}>
              {models.length === 0 ? <option value="">default</option> : models.map((m) => {
                const info = modelInfo.get(m)
                const ctx = info?.contextLength ? ` · ${info.contextLength >= 1000 ? `${Math.round(info.contextLength / 1000)}k` : info.contextLength} ctx` : ""
                return <option key={m} value={m}>{`${m}${info?.loaded ? " ● loaded" : ""}${ctx}`}</option>
              })}
            </select>
            <span className="composer-spacer" />
            {running && draft.trim() ? <Button label="Queue" icon={<Send size={14} />} variant="secondary" onClick={submit} /> : null}
            {running ? <Button label="Stop" icon={<Square size={14} />} variant="destructive" onClick={() => void window.api.backend.cancel(currentRunRef.current || undefined)} /> : null}
            {!running ? <Button label="Send" icon={<Send size={14} />} variant="primary" isDisabled={!draft.trim()} onClick={submit} /> : null}
          </div>
          </div>
          {transcript.length === 0 && !running ? (
            <Text type="supporting">Enter to send · Shift+Enter for a new line · @ references a file in the workspace</Text>
          ) : null}
          </div>
        </div>
      </section>

      {inspectorOpen ? (
        <aside className="agents-inspector">
          <VStack gap={3}>
            <HStack gap={2} align="center">
              <Heading level={2}>Context</Heading>
              <div style={{ marginLeft: "auto" }}>
                <button className="icon-btn" aria-label="Close context panel" onClick={() => applyInspector(false)}>
                  <X size={14} />
                </button>
              </div>
            </HStack>
            <MetadataList>
              {workspace ? (
                <MetadataListItem label="Workspace">
                  <HStack gap={2} align="center">
                    <span title={workspace}>{middleTruncate(workspace, 34)}</span>
                    <button
                      className="icon-btn"
                      aria-label="Copy workspace path"
                      onClick={() => {
                        void navigator.clipboard?.writeText(workspace).catch(() => {})
                        notify({ kind: "info", title: "Copied", body: "Workspace path copied to the clipboard." })
                      }}
                    >
                      <Copy size={12} />
                    </button>
                  </HStack>
                </MetadataListItem>
              ) : null}
              {sessionId || thread?.sessionId ? (
                <MetadataListItem label="Session">
                  <span title={sessionId || thread?.sessionId}>{middleTruncate(sessionId || thread?.sessionId || "", 24)}</span>
                </MetadataListItem>
              ) : null}
              <MetadataListItem label="State">
                <HStack gap={2} align="center">
                  <StatusDot variant={running ? "success" : "neutral"} label="Session state" />
                  <Text>{running ? "Running" : "Idle"}</Text>
                </HStack>
              </MetadataListItem>
              {usageInfo ? (
                <MetadataListItem label="Last usage">
                  <Text>{formatUsage(usageInfo)}</Text>
                </MetadataListItem>
              ) : null}
              {pressure ? (
                <MetadataListItem label="Context">
                  <div className="context-meter">
                    <div className="context-meter-bar" role="img" aria-label={`Last prompt used ${Math.round(pressure.ratio * 100)} percent of the context window`}>
                      <div
                        className="context-meter-fill"
                        style={{
                          width: `${Math.max(2, Math.round(pressure.ratio * 100))}%`,
                          ...(pressure.ratio >= 0.85 ? { background: "var(--color-text-danger, #e5534b)" } : {}),
                        }}
                      />
                    </div>
                    <Text type="supporting">
                      {`${pressure.lastPromptTokens.toLocaleString()} of ${pressure.contextWindow.toLocaleString()} tokens · last prompt`}
                    </Text>
                  </div>
                </MetadataListItem>
              ) : null}
            </MetadataList>
          </VStack>
        </aside>
      ) : null}
    </div>
  )
}
