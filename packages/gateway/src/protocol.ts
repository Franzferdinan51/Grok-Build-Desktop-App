/**
 * protocol.ts — the gateway wire protocol + ACP -> AppEvent mapping.
 *
 * The event protocol is the SAME typed union as the desktop app:
 * `AppEvent` from packages/types ({runId, sessionId, seq, ts} envelopes).
 * This module imports those types; it does not fork them.
 */
import type { AppEvent, PlanEntry, ToolStatus } from "../../types/src/index.ts"

export type GatewayMethod = "status" | "models" | "systemone" | "lmstudio" | "sessions" | "run" | "cancel"

export type ClientMessage =
  | { type: "auth"; token: string }
  | { type: "request"; id: string; method: GatewayMethod; params?: Record<string, unknown> }
  | { type: "decision"; runId: string; requestId: string; outcome: string; optionId?: string }

const METHODS: ReadonlySet<string> = new Set(["status", "models", "systemone", "lmstudio", "sessions", "run", "cancel"])

/** Validate one raw client frame. Unknown shapes are rejected, never guessed at. */
export function parseClientMessage(raw: string): { ok: true; message: ClientMessage } | { ok: false; error: string } {
  let value: unknown
  try { value = JSON.parse(raw) } catch { return { ok: false, error: "frame is not JSON" } }
  if (!value || typeof value !== "object") return { ok: false, error: "frame is not an object" }
  const msg = value as Record<string, unknown>
  if (msg.type === "auth") {
    if (typeof msg.token !== "string" || !msg.token) return { ok: false, error: "auth requires a token string" }
    return { ok: true, message: { type: "auth", token: msg.token } }
  }
  if (msg.type === "request") {
    if (typeof msg.id !== "string" || !msg.id) return { ok: false, error: "request requires an id" }
    if (typeof msg.method !== "string" || !METHODS.has(msg.method)) return { ok: false, error: `unknown method: ${String(msg.method)}` }
    const params = msg.params && typeof msg.params === "object" ? (msg.params as Record<string, unknown>) : undefined
    return { ok: true, message: { type: "request", id: msg.id, method: msg.method as GatewayMethod, params } }
  }
  if (msg.type === "decision") {
    if (typeof msg.runId !== "string" || typeof msg.requestId !== "string" || typeof msg.outcome !== "string") {
      return { ok: false, error: "decision requires runId, requestId, outcome" }
    }
    return {
      ok: true,
      message: {
        type: "decision",
        runId: msg.runId,
        requestId: msg.requestId,
        outcome: msg.outcome,
        optionId: typeof msg.optionId === "string" ? msg.optionId : undefined,
      },
    }
  }
  return { ok: false, error: `unknown message type: ${String(msg.type)}` }
}

/* ------------------------------------------------------------------ */
/* ACP session/update -> AppEvent (packages/types union)               */
/* ------------------------------------------------------------------ */

export type EventSink = {
  runId: string
  sessionId?: string
  seq: number
  emit: (event: AppEvent) => void
}

function envelope<TType extends string, TPayload>(sink: EventSink, type: TType, payload: TPayload): AppEvent {
  sink.seq += 1
  return { runId: sink.runId, sessionId: sink.sessionId, seq: sink.seq, ts: Date.now(), type, payload } as AppEvent
}

function toolStatus(value: unknown): ToolStatus {
  const s = typeof value === "string" ? value : ""
  if (s === "completed" || s === "failed" || s === "in_progress" || s === "pending" || s === "paused") return s
  return "in_progress"
}

/** Map one ACP `session/update` payload to zero or more AppEvents. Pure. */
export function acpUpdateToEvents(sink: EventSink, update: Record<string, any>): AppEvent[] {
  const kind = update?.sessionUpdate
  const text = update?.content?.text
  switch (kind) {
    case "agent_message_chunk":
      return typeof text === "string" && text ? [envelope(sink, "text.delta", { text })] : []
    case "agent_thought_chunk":
      return typeof text === "string" && text ? [envelope(sink, "thought.delta", { text })] : []
    case "tool_call":
      return [envelope(sink, "tool.start", {
        toolCallId: String(update.toolCallId ?? update.tool_call_id ?? ""),
        title: String(update.title || update.rawInput?.command || "tool").slice(0, 160),
        kind: typeof update.kind === "string" ? update.kind : undefined,
        rawInput: update.rawInput,
      })]
    case "tool_call_update":
      return [envelope(sink, "tool.update", {
        toolCallId: String(update.toolCallId ?? update.tool_call_id ?? ""),
        status: toolStatus(update.status),
        content: update.content ?? update.rawOutput,
      })]
    case "plan": {
      const entries: PlanEntry[] = (Array.isArray(update.entries) ? update.entries : []).map((e: any) => ({
        content: String(e?.content ?? ""),
        status: e?.status === "completed" || e?.status === "in_progress" ? e.status : "pending",
        priority: e?.priority === "high" || e?.priority === "medium" || e?.priority === "low" ? e.priority : undefined,
      }))
      return [envelope(sink, "plan.update", { entries })]
    }
    case "usage_update":
      return [envelope(sink, "usage.update", {
        inputTokens: typeof update.inputTokens === "number" ? update.inputTokens : undefined,
        outputTokens: typeof update.outputTokens === "number" ? update.outputTokens : undefined,
        contextUsed: typeof update.used === "number" ? update.used : undefined,
        contextWindow: typeof update.size === "number" ? update.size : undefined,
      })]
    default:
      return []
  }
}

export function runStateEvent(sink: EventSink, state: "running" | "completed" | "failed" | "cancelled", error?: string): AppEvent {
  return envelope(sink, "run.state", error ? { state, error } : { state })
}

export function permissionRequestEvent(
  sink: EventSink,
  requestId: string,
  request: { title?: string; toolCall?: unknown; options: Array<{ optionId: string; name: string; kind: string }> },
): AppEvent {
  const toolCall = request.toolCall as Record<string, any> | undefined
  return envelope(sink, "permission.request", {
    requestId,
    title: request.title,
    toolCallId: typeof toolCall?.toolCallId === "string" ? toolCall.toolCallId : undefined,
    options: request.options,
  })
}

/* ------------------------------------------------------------------ */
/* grok-local text surface parsers (pure; fixtures in protocol.test)   */
/* ------------------------------------------------------------------ */

export type ParsedModels = { defaultModel?: string; models: string[] }

/** Parse `grok-local models` output: "- id" / "* id (default)" lines under "Available models:". */
export function parseModelsList(stdout: string): ParsedModels {
  const models: string[] = []
  let defaultModel: string | undefined
  let inList = false
  for (const line of stdout.split("\n")) {
    if (/^Default model:\s*(.+)$/.test(line)) defaultModel = line.replace(/^Default model:\s*/, "").trim()
    if (/^Available models:/.test(line)) { inList = true; continue }
    if (!inList) continue
    const m = line.match(/^\s*([-*])\s+(\S+)(?:\s+\(default\))?\s*$/)
    if (m) {
      models.push(m[2])
      if (m[1] === "*") defaultModel = m[2]
    }
  }
  return { defaultModel, models }
}

export type ParsedSession = { id: string; created: string; updated: string; status: string; summary: string }

/** Parse `grok-local sessions list` fixed-column output (header row skipped). */
export function parseSessionsList(stdout: string): ParsedSession[] {
  const sessions: ParsedSession[] = []
  for (const line of stdout.split("\n")) {
    const m = line.match(/^([0-9a-f]{8}-[0-9a-f0-9-]+)\s+(\d{4}-\d{2}-\d{2})\s+(\d{4}-\d{2}-\d{2})\s+(\S+)\s*(.*)$/)
    if (m) sessions.push({ id: m[1], created: m[2], updated: m[3], status: m[4], summary: m[5].trim() })
  }
  return sessions
}
