/**
 * acp.ts — one grok-local ACP run over stdio (`grok-local agent stdio`).
 *
 * Adapted from the desktop main process client
 * (packages/desktop/src/main/grok-acp.ts): same JSON-RPC handshake
 * (initialize -> optional cached_token authenticate -> session/new ->
 * session/prompt), same fail-closed permission behaviour. The gateway
 * adds a permission broker hook: when a client is connected it may answer
 * a permission.request; with no answer inside the timeout the request is
 * cancelled, never auto-approved.
 */
import { spawn, type ChildProcess } from "node:child_process"

export type AcpPermissionOption = { optionId: string; name: string; kind: string }
export type AcpPermissionRequest = { options: AcpPermissionOption[]; toolCall?: unknown; title?: string }
export type AcpPermissionResponse = { outcome: { outcome: "selected"; optionId: string } | { outcome: "cancelled" } }

export type AcpProbe = { protocolVersion: number | null; agentCapabilities: Record<string, any>; authMethodIds: string[] }

export type AcpRunCallbacks = {
  onSession?: (sessionId: string) => void
  onUpdate?: (update: Record<string, any>) => void
  onProbe?: (probe: AcpProbe) => void
  onBackgroundWork?: (items: Array<Record<string, any>>) => void
  onReplayComplete?: () => void
  onPermissionRequest?: (request: AcpPermissionRequest) => Promise<AcpPermissionResponse>
}

const objectValue = (value: unknown): Record<string, any> => value && typeof value === "object" ? value as Record<string, any> : {}
const stringValue = (...values: unknown[]) => values.find((value): value is string => typeof value === "string" && Boolean(value.trim()))?.trim()

/** Inspectable snapshot of what the agent actually negotiated at initialize. Mirrors the desktop client (grok-acp.ts). */
export function acpProbeFromInitialize(initialized: Record<string, any>): AcpProbe {
  const authMethods = Array.isArray(initialized.authMethods) ? initialized.authMethods : []
  return {
    protocolVersion: typeof initialized.protocolVersion === "number" ? initialized.protocolVersion : null,
    agentCapabilities: objectValue(initialized.agentCapabilities),
    authMethodIds: authMethods.map((method: any) => stringValue(method?.id)).filter((id): id is string => Boolean(id)),
  }
}

/** ACP v2 prompt responses carry the inserted message's id; v1 responses do not. */
export function promptMessageIdFromResult(completed: Record<string, any>): string | null {
  return stringValue(completed.messageId, completed.message_id) || null
}

/** ACP v2 state updates may carry a background-work list (terminals/tool calls/subagents still running). */
export function backgroundWorkFromUpdate(update: Record<string, any>): Array<Record<string, any>> | null {
  const list = [update.background, update.backgroundWork, update.background_work].find((value) => Array.isArray(value))
  return Array.isArray(list) ? list.map((item) => objectValue(item)) : null
}

/** ACP v2 adds a "paused" tool-call status alongside pending/in_progress/completed/failed. */
export function isPausedToolUpdate(update: Record<string, any>): boolean {
  return stringValue(update.status)?.toLowerCase() === "paused"
}

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void; timer?: NodeJS.Timeout }

const TIMEOUTS: Record<string, number> = { initialize: 20_000, authenticate: 20_000, "session/new": 30_000 }

export function runAcpPrompt(
  prompt: string,
  options: { cli: string; cwd: string; model?: string; signal?: AbortSignal },
  callbacks: AcpRunCallbacks = {},
): Promise<{ text: string; sessionId: string; stopReason: string | null; probe: AcpProbe | null; messageId: string | null }> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) { reject(new Error("ACP run aborted")); return }
    let child: ChildProcess
    try {
      const args = ["--permission-mode", "default"]
      if (options.model?.trim()) args.push("--model", options.model.trim())
      args.push("agent", "stdio")
      child = spawn(options.cli, args, {
        cwd: options.cwd,
        env: { ...process.env, XAI_API_KEY: undefined } as NodeJS.ProcessEnv,
        stdio: ["pipe", "pipe", "pipe"],
      })
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)))
      return
    }

    let settled = false
    let nextId = 1
    let inputBuffer = ""
    let stderr = ""
    let output = ""
    let sessionId = ""
    let promptSent = false
    let probe: AcpProbe | null = null
    let messageId: string | null = null
    const pending = new Map<number, Pending>()

    const terminate = () => { try { child.kill("SIGTERM") } catch { /* already closed */ } }
    const fail = (error: Error) => {
      if (settled) return
      settled = true
      for (const req of pending.values()) { if (req.timer) clearTimeout(req.timer); req.reject(error) }
      pending.clear()
      terminate()
      reject(error)
    }
    const finish = (stopReason: string | null) => {
      if (settled) return
      settled = true
      for (const req of pending.values()) if (req.timer) clearTimeout(req.timer)
      pending.clear()
      terminate()
      resolve({ text: output, sessionId, stopReason, probe, messageId })
    }
    const send = (message: unknown) => { if (!settled) child.stdin?.write(`${JSON.stringify(message)}\n`) }
    const request = (method: string, params: unknown): Promise<any> => new Promise((res, rej) => {
      const id = nextId++
      const state: Pending = { resolve: res, reject: rej }
      const timeout = TIMEOUTS[method]
      if (timeout !== undefined) {
        state.timer = setTimeout(() => { pending.delete(id); rej(new Error(`${method} timed out`)) }, timeout)
        state.timer.unref?.()
      }
      pending.set(id, state)
      send({ jsonrpc: "2.0", id, method, params })
    })
    const onAbort = () => fail(new Error("ACP run aborted"))
    options.signal?.addEventListener("abort", onAbort, { once: true })

    child.stdout?.on("data", (chunk: Buffer) => {
      inputBuffer += chunk.toString()
      let newline = -1
      while ((newline = inputBuffer.indexOf("\n")) >= 0) {
        const line = inputBuffer.slice(0, newline).trim()
        inputBuffer = inputBuffer.slice(newline + 1)
        if (!line) continue
        let message: Record<string, any>
        try { message = JSON.parse(line) } catch { continue }
        if (message.id !== undefined && (message.result !== undefined || message.error !== undefined)) {
          const state = pending.get(Number(message.id))
          if (!state) continue
          pending.delete(Number(message.id))
          if (state.timer) clearTimeout(state.timer)
          if (message.error) state.reject(new Error(String(message.error.message || JSON.stringify(message.error))))
          else state.resolve(message.result || {})
          continue
        }
        if (message.id !== undefined && message.method === "session/request_permission") {
          const choices = (Array.isArray(message.params?.options) ? message.params.options : []) as AcpPermissionOption[]
          const request: AcpPermissionRequest = {
            options: choices,
            toolCall: message.params?.toolCall,
            title: typeof message.params?.title === "string" ? message.params.title : undefined,
          }
          void (callbacks.onPermissionRequest
            ? callbacks.onPermissionRequest(request)
            : Promise.resolve<AcpPermissionResponse>({ outcome: { outcome: "cancelled" } }))
            .then((result) => send({ jsonrpc: "2.0", id: message.id, result }))
            .catch(() => send({ jsonrpc: "2.0", id: message.id, result: { outcome: { outcome: "cancelled" } } }))
          continue
        }
        if (!promptSent || message.params?._meta?.isReplay === true) continue
        if (message.method !== "session/update") continue
        const update = (message.params?.update || {}) as Record<string, any>
        const background = backgroundWorkFromUpdate(update)
        if (background) callbacks.onBackgroundWork?.(background)
        if (update.sessionUpdate === "replay_complete") { callbacks.onReplayComplete?.(); continue }
        if (update.sessionUpdate === "agent_message_chunk" && typeof update.content?.text === "string") output += update.content.text
        callbacks.onUpdate?.(update)
      }
    })
    child.stderr?.on("data", (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-4_000) })
    child.on("error", (error) => fail(new Error(`grok-local ACP failed: ${error.message}`)))
    child.on("close", (code) => { if (!settled) fail(new Error(`grok-local ACP exited ${code}${stderr ? `: ${stderr.trim()}` : ""}`)) })

    void (async () => {
      try {
        const initialized = await request("initialize", { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false } } }) as Record<string, any>
        probe = acpProbeFromInitialize(initialized)
        callbacks.onProbe?.(probe)
        const authMethods = Array.isArray(initialized.authMethods) ? initialized.authMethods : []
        if (authMethods.some((m: any) => m?.id === "cached_token")) {
          await request("authenticate", { methodId: "cached_token" })
        }
        const started = await request("session/new", { cwd: options.cwd, mcpServers: [] }) as Record<string, any>
        sessionId = typeof started.sessionId === "string" ? started.sessionId : ""
        if (!sessionId) throw new Error("grok-local ACP did not return a session ID")
        callbacks.onSession?.(sessionId)
        promptSent = true
        const completed = await request("session/prompt", {
          sessionId,
          prompt: [{ type: "text", text: prompt }],
          _meta: { mode: "agent" },
        }) as Record<string, any>
        messageId = promptMessageIdFromResult(completed)
        finish(typeof completed.stopReason === "string" ? completed.stopReason : null)
      } catch (error) { fail(error instanceof Error ? error : new Error(String(error))) }
    })()
  })
}
