# @grok-build/gateway — tailnet WebUI gateway (Phase 6)

A standalone Node process (no Electron) that serves the Grok Build Desktop
React renderer as an installable **PWA** and lets any device on the tailnet
steer local grok-local sessions from a browser.

## Architecture choice

The desktop main process is Electron-bound (IPC, safeStorage, node-pty), so
reusing it from a headless gateway was impractical without dragging Electron
along. The gateway instead talks to the same backends the desktop uses:

- **Runs:** grok-local over ACP stdio (`grok-local agent stdio`), the same
  JSON-RPC handshake as `packages/desktop/src/main/grok-acp.ts`. Permission
  requests are brokered to the connected client; no answer within 60 s means
  **cancelled** (fail-closed, never auto-approved).
- **Catalog/status probes (read-only):** `grok-local version --json`,
  `grok-local models`, `grok-local sessions list`, the SystemOne shim
  `GET :8766/healthz` (+ config pins / last-route file), and LM Studio
  `GET :1234/api/v0/models`. The gateway **never loads or unloads a model**;
  its only LM Studio call is that GET.

## Wire protocol

WebSocket at `/ws`. First frame must be `{type:"auth", token}` (5 s window).
Requests are `{type:"request", id, method, params}` with methods
`status | models | systemone | lmstudio | sessions | run | cancel`, answered
by `{type:"response", id, ok, result|error}`. Run streaming uses the **same
typed event union as the desktop** — `AppEvent` from `packages/types`
(`{runId, sessionId, seq, ts}` envelopes: `text.delta`, `thought.delta`,
`tool.start/update`, `plan.update`, `usage.update`, `permission.request`,
`run.state`) — imported, not forked (`src/protocol.ts`). Permission answers
come back as `{type:"decision", runId, requestId, outcome, optionId?}`.

## Security

- **Bind:** Tailscale IP (100.64.0.0/10) when present, else loopback.
  Port **8932** — 8931 was already taken on this Mac by a tinyplanet static server, not ours to displace. Binding anything else refuses to start unless `--i-know`
  is passed explicitly. Never 0.0.0.0 by default.
- **Token:** generated on first run into `~/.grok-local/gateway-token`
  (mode 0600; `GROK_GATEWAY_TOKEN` env overrides), printed **once** at
  startup, compared in constant time, never placed in a URL or logged.
- **Rate limit:** 5 failed auths from one address inside a minute lock that
  address out for a minute.
- **Off by default:** nothing starts the gateway automatically. Start it
  manually with `pnpm gateway` from the repo root (no launchd agent in v1).

## Run it

```sh
pnpm build:react          # in packages/desktop — produces out/renderer-react
pnpm gateway              # from the repo root
# -> grok-build-gateway listening on http://100.68.208.113:8932
```

Open that URL on any tailnet device, paste the token when prompted, and the
Agents shell works over the WebSocket shim (see
`packages/desktop/src/renderer-react/gateway-api.ts` for the exact subset —
everything outside it is reported as unavailable, not faked).

## PWA

The gateway serves the renderer build statically, injects the manifest
link + service-worker registration into `index.html`, and serves
`/manifest.webmanifest` + `/sw.js` from `public/`. The service worker caches
the **shell only** (offline launch); live data always needs the WebSocket.
No external CDNs or remote assets anywhere — offline-first.

## GitHub webhooks — deliberately NOT included

A webhook → local PR-review trigger needs a public ingress. This box is
tailnet-only by design and has no public ingress; adding one would mean a
tunnel dependency and a new attack surface for a nice-to-have. Skipped and
recorded here per the Phase 6 plan. If it is ever wanted, the safe shape is
a separate, HMAC-verified, tailnet-external relay — a new decision, not a
flag on this gateway.
