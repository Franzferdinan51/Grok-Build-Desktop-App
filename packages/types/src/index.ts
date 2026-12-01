/**
 * @grok-build/types — the shared contract.
 *
 * One typed event union spoken by:
 *   - the Electron main process (ACP session manager, PTY, fs watcher, status hub)
 *   - the preload bridge
 *   - the renderer (React + Astryx)
 *   - later, the Phase 6 tailnet WebSocket gateway (same union, no rework)
 *
 * Events are produced from grok-local's ACP stream (`grok-local agent stdio`)
 * plus local main-process services. Every event carries an envelope:
 * { runId, sessionId?, seq, ts } — seq is monotonic per run.
 */

export type RunId = string
export type SessionId = string
export type RequestId = string

export interface EventEnvelope<TType extends string, TPayload> {
  runId: RunId
  sessionId?: SessionId
  seq: number
  ts: number
  type: TType
  payload: TPayload
}

export type RunState = "queued" | "running" | "completed" | "failed" | "cancelled"

export type ToolStatus = "pending" | "in_progress" | "completed" | "failed" | "paused"

export interface PlanEntry {
  content: string
  status: "pending" | "in_progress" | "completed"
  priority?: "high" | "medium" | "low"
}

export interface PermissionOption {
  optionId: string
  name: string
  /** ACP kinds: allow_once | allow_always | reject_once | reject_always */
  kind: string
}

export type AppEvent =
  | EventEnvelope<"text.delta", { text: string }>
  | EventEnvelope<"thought.delta", { text: string }>
  | EventEnvelope<"tool.start", { toolCallId: string; title: string; kind?: string; rawInput?: unknown }>
  | EventEnvelope<"tool.update", { toolCallId: string; status: ToolStatus; content?: unknown }>
  | EventEnvelope<"tool.end", { toolCallId: string; status: ToolStatus }>
  | EventEnvelope<"file.changed", { path: string; change: "created" | "modified" | "deleted" }>
  | EventEnvelope<"permission.request", { requestId: RequestId; title?: string; toolCallId?: string; options: PermissionOption[] }>
  | EventEnvelope<"question.request", { requestId: RequestId; question: string; options?: string[] }>
  | EventEnvelope<"plan.update", { entries: PlanEntry[] }>
  | EventEnvelope<"subagent.start", { agentId: string; label?: string; model?: string }>
  | EventEnvelope<"subagent.update", { agentId: string; status: string; note?: string }>
  | EventEnvelope<"subagent.end", { agentId: string; status: string; summary?: string }>
  | EventEnvelope<"usage.update", { inputTokens?: number; outputTokens?: number; cachedTokens?: number; contextUsed?: number; contextWindow?: number }>
  | EventEnvelope<"run.state", { state: RunState; error?: string }>

export type AppEventType = AppEvent["type"]

/** Renderer -> main answer for a permission.request / question.request. */
export interface RequestDecision {
  runId: RunId
  requestId: RequestId
  /** PermissionOption.optionId, or "cancelled". For questions: the chosen/typed answer. */
  outcome: string
}

/** Model catalog entry, merged from grok-local `models` + LM Studio /api/v0/models. */
export interface ModelInfo {
  id: string
  name?: string
  /** Which local engine serves it. */
  engine: "lmstudio" | "maya" | "strata" | "other"
  baseUrl?: string
  loaded?: boolean
  contextWindow?: number
  quantization?: string
  isDefault?: boolean
}

export type ModelSelectionMode = "pinned" | "auto"
export type ThinkingLevel = "off" | "low" | "medium" | "high" | "xhigh" | "ultra" | "auto"

export interface SystemOneStatus {
  shimHealthy: boolean
  shimUrl: string
  decisionModel: string
  fastModel: string
  modelSelection: ModelSelectionMode
  thinking: ThinkingLevel
  lastDecision?: {
    tier?: string
    effort?: string
    confidence?: number
    uncertain?: boolean
    secondOpinion?: boolean
    at?: number
  } | null
}

export interface BackendStatus {
  available: boolean
  command?: string
  /** grok-local version, e.g. "0.7.0" */
  version?: string
  /** upstream grok-build base, e.g. "1.0.45" */
  grokBuildBase?: string
  error?: string
}

export interface StatusSnapshot {
  backend: BackendStatus
  lmstudio: { reachable: boolean; loadedModels: string[] }
  systemone: SystemOneStatus
  telegram: { connected: boolean }
}

/* ------------------------------------------------------------------ */
/* Legacy exports (pre-modernization) — retained so existing imports  */
/* of @grok-build/types keep compiling.                               */
/* ------------------------------------------------------------------ */

export type { ElectronAPI, TelegramStatus } from "../../desktop/src/preload/index"

export type Provider = "grok" | "lmstudio" | "openai" | "codex"

export type AppSettings = {
  activeProvider: Provider
  thinkingEnabled: boolean
  autoApproveTools: boolean
  theme: "dark" | "light"
}

export type Session = {
  id: string
  provider: Provider
  model?: string
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
}

export type ChatMessage = {
  id: string
  role: "user" | "assistant" | "system" | "tool"
  content: string
  toolCalls?: ToolCall[]
  toolCallId?: string
  name?: string
  timestamp: number
}

export type ToolCall = {
  id: string
  name: string
  arguments: Record<string, unknown>
}
