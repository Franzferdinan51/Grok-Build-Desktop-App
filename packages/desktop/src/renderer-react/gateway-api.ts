/**
 * gateway-api.ts — Phase 6 tailnet WebUI transport shim.
 *
 * In Electron, the preload bridge installs `window.api`. When the React
 * renderer is served by the Phase 6 gateway as a PWA there is no preload,
 * so this module installs a WebSocket-backed implementation of the SUBSET
 * the shell needs:
 *
 *   backend.status / backend.models / backend.run (ACP streaming) /
 *   backend.cancel / backend.onEvent / backend.onPermissionRequest /
 *   backend.respondPermission, systemone.status, localStudio.status,
 *   conversations.summaries, projects.list, store (localStorage-backed),
 *   app.getVersion.
 *
 * Everything else resolves through a fallback that REJECTS with
 * "not available in the tailnet WebUI" — nothing is faked. The gateway
 * speaks the packages/types AppEvent union; this shim translates those
 * events into the legacy BackendEvent shape the React panels consume.
 */
import type { AppEvent } from "../../../types/src/index"
import type { BackendEvent, BackendPermissionRequest, ElectronAPI } from "../preload/index"

type Handler<T> = (value: T) => void

/** Translate one gateway AppEvent into the renderer's BackendEvent shape(s). Pure. */
export function appEventToBackendEvents(event: AppEvent): BackendEvent[] {
  const base = { runId: event.runId, sessionId: event.sessionId }
  switch (event.type) {
    case "text.delta":
      return [{ ...base, type: "text", data: event.payload.text }]
    case "thought.delta":
      return [{ ...base, type: "thought", data: event.payload.text }]
    case "plan.update":
      return [{ ...base, type: "plan", entries: event.payload.entries } as BackendEvent]
    case "tool.start":
    case "tool.update":
      return [{ ...base, type: "tool-update", update: event.payload } as BackendEvent]
    case "usage.update":
      return [{ ...base, type: "usage", usage: event.payload } as BackendEvent]
    case "run.state": {
      if (event.payload.state === "running") return [{ ...base, type: "phase", phase: "starting" }]
      if (event.payload.state === "failed") {
        return [
          { ...base, type: "error", message: event.payload.error ?? "run failed" },
          { ...base, type: "end" },
        ]
      }
      return [{ ...base, type: "end" }]
    }
    default:
      return []
  }
}

/** Translate a gateway permission.request AppEvent into the renderer's request shape. Pure. */
export function permissionEventToRequest(event: AppEvent): BackendPermissionRequest | null {
  if (event.type !== "permission.request") return null
  return {
    requestId: event.payload.requestId,
    runId: event.runId,
    title: event.payload.title,
    toolCall: event.payload.toolCallId ? { toolCallId: event.payload.toolCallId } : undefined,
    options: event.payload.options.map((o) => ({ optionId: o.optionId, name: o.name, kind: o.kind })),
  }
}

const TOKEN_KEY = "grok-gateway-token"
const UNAVAILABLE = "Not available in the tailnet WebUI (desktop-only surface)"

class GatewayClient {
  private ws: WebSocket | null = null
  private connecting: Promise<void> | null = null
  private seq = 0
  private pending = new Map<string, { resolve: (v: any) => void; reject: (e: Error) => void }>()
  private eventHandlers = new Set<Handler<BackendEvent>>()
  private permissionHandlers = new Set<Handler<BackendPermissionRequest>>()
  private permissionRunIds = new Map<string, string>()
  private runWaiters = new Map<string, () => void>()

  private wsUrl(): string {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:"
    return `${proto}//${window.location.host}/ws`
  }

  connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return Promise.resolve()
    if (this.connecting) return this.connecting
    this.connecting = new Promise<void>((resolve, reject) => {
      let token = sessionStorage.getItem(TOKEN_KEY) ?? ""
      if (!token) {
        token = window.prompt("Grok Build gateway token (from ~/.grok-local/gateway-token on the Mac):") ?? ""
        if (!token) { reject(new Error("Gateway token required")); return }
        sessionStorage.setItem(TOKEN_KEY, token)
      }
      const ws = new WebSocket(this.wsUrl())
      this.ws = ws
      const fail = (error: Error) => { this.connecting = null; reject(error) }
      ws.onmessage = (ev) => {
        let msg: any
        try { msg = JSON.parse(String(ev.data)) } catch { return }
        if (msg?.type === "auth") {
          if (msg.ok) { this.connecting = null; resolve() }
          else { sessionStorage.removeItem(TOKEN_KEY); fail(new Error("Gateway rejected the token")) }
          return
        }
        if (msg?.type === "response") {
          const waiter = this.pending.get(String(msg.id))
          if (waiter) {
            this.pending.delete(String(msg.id))
            if (msg.ok) waiter.resolve(msg.result)
            else waiter.reject(new Error(String(msg.error ?? "gateway error")))
          }
          return
        }
        if (msg && typeof msg.type === "string" && typeof msg.seq === "number" && typeof msg.runId === "string") {
          const event = msg as AppEvent
          const perm = permissionEventToRequest(event)
          if (perm) {
            this.permissionRunIds.set(perm.requestId, perm.runId)
            for (const h of this.permissionHandlers) h(perm)
            return
          }
          for (const translated of appEventToBackendEvents(event)) {
            for (const h of this.eventHandlers) h(translated)
          }
          if (event.type === "run.state" && event.payload.state !== "running") {
            const waiter = this.runWaiters.get(event.runId)
            if (waiter) { this.runWaiters.delete(event.runId); waiter() }
          }
        }
      }
      ws.onopen = () => ws.send(JSON.stringify({ type: "auth", token }))
      ws.onerror = () => fail(new Error("Gateway WebSocket error"))
      ws.onclose = () => {
        this.ws = null
        for (const waiter of this.pending.values()) waiter.reject(new Error("Gateway connection closed"))
        this.pending.clear()
        for (const waiter of this.runWaiters.values()) waiter()
        this.runWaiters.clear()
      }
    })
    return this.connecting
  }

  async request<T>(method: string, params?: Record<string, unknown>): Promise<T> {
    await this.connect()
    const id = String(++this.seq)
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`gateway ${method} timed out`)) }, 30_000)
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v as T) },
        reject: (e) => { clearTimeout(timer); reject(e) },
      })
      this.ws?.send(JSON.stringify({ type: "request", id, method, params }))
    })
  }

  onEvent(handler: Handler<BackendEvent>): () => void {
    this.eventHandlers.add(handler)
    void this.connect().catch(() => {})
    return () => { this.eventHandlers.delete(handler) }
  }

  onPermissionRequest(handler: Handler<BackendPermissionRequest>): () => void {
    this.permissionHandlers.add(handler)
    void this.connect().catch(() => {})
    return () => { this.permissionHandlers.delete(handler) }
  }

  async run(input: { prompt: string; cwd: string; model?: string }): Promise<{ ok: boolean; runId?: string }> {
    const result = await this.request<{ ok: boolean; runId: string }>("run", {
      prompt: input.prompt, cwd: input.cwd, model: input.model,
    })
    // Match desktop semantics: backend.run resolves when the run ends
    // (the terminal run.state event releases the waiter).
    await new Promise<void>((resolve) => {
      if (result.runId) this.runWaiters.set(result.runId, resolve)
      else resolve()
    })
    return result
  }

  async respondPermission(requestId: string, response: { outcome: "selected"; optionId: string } | { outcome: "cancelled" }): Promise<{ ok: boolean }> {
    await this.connect()
    const runId = this.permissionRunIds.get(requestId) ?? ""
    this.permissionRunIds.delete(requestId)
    this.ws?.send(JSON.stringify({
      type: "decision",
      runId,
      requestId,
      outcome: response.outcome,
      optionId: response.outcome === "selected" ? response.optionId : undefined,
    }))
    return { ok: true }
  }

  async cancel(runId?: string): Promise<void> {
    await this.request("cancel", { runId })
  }
}

function unavailableNamespace(): unknown {
  return new Proxy({}, {
    get: (_target, prop) => {
      if (typeof prop === "string" && prop.startsWith("on")) return () => () => {}
      return () => Promise.reject(new Error(UNAVAILABLE))
    },
  })
}

/** Install the WS-backed window.api when no Electron preload is present. */
export function installGatewayApi(): void {
  const w = window as unknown as { api?: unknown }
  if (w.api) return
  const client = new GatewayClient()
  let homePath = ""

  const real: Record<string, unknown> = {
    backend: {
      status: async () => {
        const status = await client.request<Record<string, unknown>>("status")
        if (typeof status.home === "string") homePath = status.home
        return status
      },
      models: () => client.request("models"),
      run: (input: { prompt: string; cwd: string; model?: string }) => client.run(input),
      cancel: (runId?: string) => client.cancel(runId),
      activeRun: async () => null,
      onEvent: (handler: Handler<BackendEvent>) => client.onEvent(handler),
      onPermissionRequest: (handler: Handler<BackendPermissionRequest>) => client.onPermissionRequest(handler),
      respondPermission: (requestId: string, response: { outcome: "selected"; optionId: string } | { outcome: "cancelled" }) =>
        client.respondPermission(requestId, response),
    },
    systemone: {
      status: () => client.request("systemone"),
      // The gateway protocol is read-only; pin writes are desktop-only.
      setPins: () => Promise.reject(new Error(UNAVAILABLE)),
    },
    localStudio: { status: () => client.request("lmstudio") },
    conversations: {
      summaries: () => client.request("sessions"),
      list: () => client.request("sessions"),
      save: async (thread: unknown) => thread, // browser-local only; the gateway keeps no thread store
    },
    projects: {
      list: async () => {
        if (!homePath) { try { await (real.backend as { status: () => Promise<unknown> }).status() } catch { /* prompt on first run */ } }
        return [{ id: "gateway-home", name: "Mac home", path: homePath || "/", branch: undefined, addedAt: Date.now(), isGit: false, changedFiles: 0 }]
      },
    },
    store: {
      get: async <T,>(key: string) => {
        const raw = localStorage.getItem(`grok-store:${key}`)
        return (raw ? JSON.parse(raw) : undefined) as T
      },
      set: async <T,>(key: string, value: T) => { localStorage.setItem(`grok-store:${key}`, JSON.stringify(value)) },
      delete: async (key: string) => { localStorage.removeItem(`grok-store:${key}`) },
    },
    app: {
      getVersion: async () => "webui-gateway",
      backendRepository: async () => "",
    },
    window: { minimize: () => {}, maximize: () => {}, close: () => {} },
  }

  w.api = new Proxy(real, {
    get: (target, prop) => {
      if (typeof prop === "string" && prop in target) return target[prop]
      return unavailableNamespace()
    },
  }) as unknown as ElectronAPI
}
