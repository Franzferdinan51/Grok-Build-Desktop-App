/**
 * server.ts — Grok Build Desktop tailnet gateway (Phase 6).
 *
 * A standalone Node process (no Electron) that:
 *   - serves the React renderer build as an installable PWA (offline shell),
 *   - speaks the packages/types AppEvent union over a token-authenticated
 *     WebSocket, backed by grok-local ACP stdio runs + read-only probes of
 *     the SystemOne shim (:8766) and LM Studio (:1234),
 *   - binds ONLY to the machine's Tailscale IP (100.64.0.0/10) or loopback.
 *     Any other bind requires the explicit --i-know flag. Default port 8932.
 *
 * Off by default: it runs only when started (`pnpm gateway`). The token is
 * generated on first run (~/.grok-local/gateway-token, 0600) and printed
 * once here at startup; it is never logged again and never put in a URL.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { existsSync, readFileSync, statSync } from "node:fs"
import { networkInterfaces } from "node:os"
import { dirname, extname, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"
import { randomUUID } from "node:crypto"
import { AuthRateLimiter, loadOrCreateToken, tokenEquals } from "./auth.ts"
import { acceptUpgrade, WsConnection } from "./ws.ts"
import {
  acpUpdateToEvents, parseClientMessage, permissionRequestEvent, runStateEvent,
  type ClientMessage, type EventSink,
} from "./protocol.ts"
import { runAcpPrompt, type AcpPermissionResponse } from "./acp.ts"
import { backendStatus, lmStudioProbe, modelCatalog, resolveGrokLocal, sessionsList, systemOneStatus } from "./services.ts"

const HERE = dirname(fileURLToPath(import.meta.url))
const PUBLIC_DIR = join(HERE, "..", "public")
const DEFAULT_PORT = 8932

/* ------------------------------------------------------------------ */
/* Bind safety                                                         */
/* ------------------------------------------------------------------ */

export function isLoopback(host: string): boolean {
  return host === "127.0.0.1" || host === "::1" || host === "localhost"
}

/** Tailscale assigns from the CGNAT range 100.64.0.0/10. */
export function isTailnetAddress(host: string): boolean {
  const m = host.match(/^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/)
  return Boolean(m && Number(m[1]) >= 64 && Number(m[1]) <= 127)
}

export function findTailnetAddress(): string | null {
  for (const infos of Object.values(networkInterfaces())) {
    for (const info of infos ?? []) {
      if (info.family === "IPv4" && isTailnetAddress(info.address)) return info.address
    }
  }
  return null
}

/** Decide the bind host; throws when the requested bind is unsafe without --i-know. */
export function chooseBindHost(requested: string | undefined, iKnow: boolean): string {
  if (!requested) return findTailnetAddress() ?? "127.0.0.1"
  if (isLoopback(requested) || isTailnetAddress(requested)) return requested
  if (!iKnow) {
    throw new Error(
      `Refusing to bind ${requested}: the gateway only binds loopback or a Tailscale ` +
      `address by default. Pass --i-know if you really mean to expose it further.`,
    )
  }
  return requested
}

/* ------------------------------------------------------------------ */
/* Static PWA hosting                                                  */
/* ------------------------------------------------------------------ */

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".map": "application/json",
}

/** Inject the PWA manifest link + service-worker registration into the shell. */
export function injectPwa(html: string): string {
  if (html.includes("manifest.webmanifest")) return html
  const snippet =
    `<link rel="manifest" href="/manifest.webmanifest" />` +
    `<meta name="theme-color" content="#181820" />` +
    `<script>if("serviceWorker" in navigator){window.addEventListener("load",()=>{navigator.serviceWorker.register("/sw.js").catch(()=>{})})}</script>`
  return html.replace("</head>", `${snippet}</head>`)
}

function serveFile(res: ServerResponse, path: string, inject = false): void {
  let body: Buffer | string = readFileSync(path)
  if (inject) body = injectPwa(body.toString("utf8"))
  res.writeHead(200, {
    "Content-Type": MIME[extname(path)] ?? "application/octet-stream",
    "Cache-Control": path.endsWith("index.html") ? "no-cache" : "public, max-age=3600",
  })
  res.end(body)
}

function handleHttp(staticDir: string) {
  return (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://gateway.local")
    const path = url.pathname
    if (path === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json" })
      res.end(JSON.stringify({ ok: true, service: "grok-build-gateway" }))
      return
    }
    // Gateway-owned PWA assets win over the renderer build.
    const publicPath = join(PUBLIC_DIR, normalize(path).replace(/^(\.\.[/\\])+/, ""))
    if ((path === "/manifest.webmanifest" || path === "/sw.js" || path.startsWith("/icon-")) && existsSync(publicPath) && statSync(publicPath).isFile()) {
      serveFile(res, publicPath)
      return
    }
    const filePath = join(staticDir, normalize(decodeURIComponent(path)).replace(/^(\.\.[/\\])+/, ""))
    if (existsSync(filePath) && statSync(filePath).isFile()) {
      serveFile(res, filePath, filePath.endsWith("index.html"))
      return
    }
    // SPA fallback: the shell handles routing client-side.
    const index = join(staticDir, "index.html")
    if (existsSync(index)) { serveFile(res, index, true); return }
    res.writeHead(404, { "Content-Type": "text/plain" })
    res.end("renderer build not found — run `pnpm build:react` in packages/desktop first")
  }
}

/* ------------------------------------------------------------------ */
/* Connection handling                                                 */
/* ------------------------------------------------------------------ */

type RunHandle = { abort: AbortController; sink: EventSink; owner: WsConnection }
type ConnState = { authed: boolean; remoteKey: string; authTimer: NodeJS.Timeout }

class Gateway {
  private token: string
  private limiter = new AuthRateLimiter()
  private cli = resolveGrokLocal()
  private runs = new Map<string, RunHandle>()
  private pendingPermissions = new Map<string, (r: AcpPermissionResponse) => void>()
  private conns = new WeakMap<WsConnection, ConnState>()

  constructor(token: string) {
    this.token = token
  }

  /** Register a fresh connection: it must auth within 5s or be dropped. */
  handleConnection(conn: WsConnection, remoteKey: string): void {
    const state: ConnState = {
      authed: false,
      remoteKey,
      authTimer: setTimeout(() => { if (!state.authed) conn.close(4401, "auth timeout") }, 5_000),
    }
    state.authTimer.unref?.()
    this.conns.set(conn, state)
    conn.sendJson({ type: "hello", protocol: 1, authRequired: true })
  }

  handleMessage(conn: WsConnection, raw: string): void {
    const state = this.conns.get(conn)
    if (!state) { conn.close(4401, "unknown connection"); return }
    const parsed = parseClientMessage(raw)
    if (!parsed.ok) { conn.sendJson({ type: "error", error: parsed.error }); return }
    const message = parsed.message
    if (!state.authed) {
      if (message.type !== "auth") { conn.close(4401, "auth required"); return }
      if (this.limiter.isLocked(state.remoteKey)) { conn.close(4429, "too many auth failures — try again later"); return }
      if (!tokenEquals(message.token, this.token)) {
        this.limiter.recordFailure(state.remoteKey)
        conn.sendJson({ type: "auth", ok: false })
        conn.close(4403, "bad token")
        return
      }
      this.limiter.recordSuccess(state.remoteKey)
      state.authed = true
      clearTimeout(state.authTimer)
      conn.sendJson({
        type: "auth", ok: true, protocol: 1,
        methods: ["status", "models", "systemone", "lmstudio", "sessions", "run", "cancel"],
      })
      return
    }
    this.dispatch(conn, message).catch((error) => {
      conn.sendJson({ type: "error", error: error instanceof Error ? error.message : String(error) })
    })
  }

  releaseConnection(conn: WsConnection): void {
    const state = this.conns.get(conn)
    if (state) clearTimeout(state.authTimer)
    for (const [runId, run] of this.runs) {
      if (run.owner === conn) { run.abort.abort(); this.runs.delete(runId) }
    }
    for (const [key, resolve] of this.pendingPermissions) {
      if (key.startsWith(`${connId(conn)}:`)) { resolve({ outcome: { outcome: "cancelled" } }); this.pendingPermissions.delete(key) }
    }
  }

  private async dispatch(conn: WsConnection, message: ClientMessage): Promise<void> {
    if (message.type === "decision") {
      const key = `${connId(conn)}:${message.runId}:${message.requestId}`
      const resolve = this.pendingPermissions.get(key)
      if (resolve) {
        this.pendingPermissions.delete(key)
        resolve(message.outcome === "selected" && message.optionId
          ? { outcome: { outcome: "selected", optionId: message.optionId } }
          : { outcome: { outcome: "cancelled" } })
      }
      return
    }
    if (message.type !== "request") return
    const { id, method, params } = message
    const reply = (ok: boolean, result?: unknown, error?: string) =>
      conn.sendJson({ type: "response", id, ok, ...(ok ? { result } : { error }) })
    try {
      switch (method) {
        case "status": reply(true, await backendStatus(this.cli)); return
        case "models": reply(true, await modelCatalog(this.cli)); return
        case "systemone": reply(true, await systemOneStatus()); return
        case "lmstudio": {
          const probe = await lmStudioProbe()
          reply(true, {
            configured: true, reachable: probe.reachable, baseUrl: "http://127.0.0.1:1234",
            lmStudio: { reachable: probe.reachable, baseUrl: "http://127.0.0.1:1234", loaded: probe.loadedModels.length, total: probe.total },
          })
          return
        }
        case "sessions": reply(true, await sessionsList(this.cli)); return
        case "cancel": {
          const runId = typeof params?.runId === "string" ? params.runId : ""
          const run = this.runs.get(runId)
          if (run && run.owner === conn) run.abort.abort()
          reply(true, { cancelled: Boolean(run) })
          return
        }
        case "run": {
          const prompt = typeof params?.prompt === "string" ? params.prompt : ""
          if (!prompt.trim()) { reply(false, undefined, "run requires a non-empty prompt"); return }
          const runId = typeof params?.runId === "string" && params.runId ? params.runId : randomUUID()
          reply(true, { ok: true, runId })
          void this.startRun(conn, runId, {
            prompt,
            cwd: typeof params?.cwd === "string" && params.cwd ? params.cwd : process.env.HOME ?? "/",
            model: typeof params?.model === "string" ? params.model : undefined,
          })
          return
        }
      }
    } catch (error) {
      reply(false, undefined, error instanceof Error ? error.message : String(error))
    }
  }

  private async startRun(conn: WsConnection, runId: string, input: { prompt: string; cwd: string; model?: string }): Promise<void> {
    const abort = new AbortController()
    const sink: EventSink = { runId, seq: 0, emit: (event) => conn.sendJson(event) }
    this.runs.set(runId, { abort, sink, owner: conn })
    sink.emit(runStateEvent(sink, "running"))
    try {
      const result = await runAcpPrompt(input.prompt, { cli: this.cli, cwd: input.cwd, model: input.model, signal: abort.signal }, {
        onSession: (sessionId) => { sink.sessionId = sessionId },
        onUpdate: (update) => { for (const event of acpUpdateToEvents(sink, update)) sink.emit(event) },
        onPermissionRequest: (request) => new Promise<AcpPermissionResponse>((resolve) => {
          const requestId = randomUUID()
          const key = `${connId(conn)}:${runId}:${requestId}`
          const timer = setTimeout(() => {
            this.pendingPermissions.delete(key)
            resolve({ outcome: { outcome: "cancelled" } })
          }, 60_000)
          timer.unref?.()
          this.pendingPermissions.set(key, (r) => { clearTimeout(timer); resolve(r) })
          sink.emit(permissionRequestEvent(sink, requestId, {
            title: request.title,
            toolCall: request.toolCall,
            options: request.options.map((o) => ({ optionId: o.optionId, name: o.name ?? o.optionId, kind: o.kind ?? "" })),
          }))
        }),
      })
      sink.sessionId = result.sessionId || sink.sessionId
      sink.emit(runStateEvent(sink, result.stopReason === "cancelled" ? "cancelled" : "completed"))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      sink.emit(runStateEvent(sink, abort.signal.aborted ? "cancelled" : "failed", abort.signal.aborted ? undefined : message))
    } finally {
      this.runs.delete(runId)
    }
  }
}

const connIds = new WeakMap<WsConnection, string>()
function connId(conn: WsConnection): string {
  let id = connIds.get(conn)
  if (!id) { id = randomUUID(); connIds.set(conn, id) }
  return id
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

function parseArgs(argv: string[]): { host?: string; port: number; iKnow: boolean; staticDir: string } {
  let host: string | undefined
  let port = DEFAULT_PORT
  let iKnow = false
  let staticDir = join(HERE, "..", "..", "desktop", "out", "renderer-react")
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--host") host = argv[++i]
    else if (arg === "--port") port = Number(argv[++i] ?? DEFAULT_PORT)
    else if (arg === "--i-know") iKnow = true
    else if (arg === "--static") staticDir = argv[++i]
  }
  return { host, port, iKnow, staticDir }
}

export function main(): void {
  const args = parseArgs(process.argv.slice(2))
  const host = chooseBindHost(args.host, args.iKnow)
  const { token, created, path } = loadOrCreateToken()
  const gateway = new Gateway(token)

  const server = createServer(handleHttp(args.staticDir))
  server.on("upgrade", (req, socket, _head) => {
    const url = new URL(req.url ?? "/", "http://gateway.local")
    if (url.pathname !== "/ws") { socket.destroy(); return }
    if (!acceptUpgrade(req.headers, socket as never)) return
    const remoteKey = String(req.socket.remoteAddress ?? "unknown")
    const conn = new WsConnection(socket as never, {
      onMessage: (raw) => gateway.handleMessage(conn, raw),
      onClose: () => gateway.releaseConnection(conn),
    })
    gateway.handleConnection(conn, remoteKey)
  })

  server.listen(args.port, host, () => {
    console.log(`grok-build-gateway listening on http://${host}:${args.port} (tailnet/loopback only)`)
    console.log(`static PWA dir: ${args.staticDir}`)
    if (created) console.log(`gateway token created at ${path} (0600). Token (printed once): ${token}`)
    else console.log(`gateway token loaded from ${path} — re-run with GROK_GATEWAY_TOKEN or read that file to connect a client`)
  })
}

if (import.meta.url === `file://${process.argv[1]}`) main()
