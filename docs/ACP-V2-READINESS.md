# ACP v2 Readiness — probe evidence and feature matrix

Probed 2026-11-30 against the installed local CLI. ACP v2 reference: ACP v2
Preview announcement, 2026-11-20 (agentclientprotocol.com). This document
records what the CLI actually does today — nothing below claims v2 support
the CLI does not offer.

## The agent under test

- `grok-local 0.7.0 (f44b5927f13f)` / grok-build `1.0.45 (559751fdcec0)`
  at `~/.local/bin/grok-local` (offline-first fork; home `~/.grok-local/`).
- ACP surfaces in `--help`: `grok-local agent stdio` (stdio JSON-RPC, the
  surface this app uses), `grok-local agent serve` (WebSocket server,
  default bind `127.0.0.1:2419`, `--secret` / `GROK_AGENT_SECRET` auth),
  `grok-local agent headless` (WebSocket relay) and `agent leader`.
  There is no `acp` subcommand; ACP is `agent stdio`.
- LM Studio note: at probe time the only loaded model in LM Studio was an
  embeddings model, so no live prompt run was attempted — the probe is
  handshake-only by design (initialize does not need a loaded chat model).

## How the desktop app speaks ACP today

Two parallel clients implement the same v1 handshake:

- Desktop main: `packages/desktop/src/main/grok-acp.ts` (`runGrokAcp`),
  spawned as `grok-local [--permission-mode <mode>] [--model <m>] agent stdio`.
- Gateway: `packages/gateway/src/acp.ts` (`runAcpPrompt`), same spawn shape,
  adapted from the desktop client (its own header says so). It is a
  duplicate implementation — v2 work must be applied there too, or the two
  must be unified first (see "When the CLI moves").

Handshake (both clients): `initialize` → `authenticate` **only if**
`cached_token` is advertised → `session/new` → `session/prompt`.

- `initialize` params sent: `{ protocolVersion: 1, clientCapabilities:
  { fs: { readTextFile: false, writeTextFile: false } } }` — no
  `clientInfo`, no terminal capability.
- Methods used: `initialize`, `authenticate` (conditional),
  `session/new`, `session/prompt`; agent→client `session/request_permission`
  (answered fail-closed: cancelled unless bypass mode selects an allow
  option, or the renderer/user picks one); notifications consumed:
  `session/update` (`agent_message_chunk`, `agent_thought_chunk`,
  `tool_call`, `tool_call_update`, `plan`, `usage_update`) plus Grok's
  vendor subagent notifications (`x.ai/session_notification` /
  `_x.ai/session_notification` with `subagent_spawned`/`subagent_finished`,
  and `spawn_subagent`/`task` tool calls).
- Timeouts: initialize/authenticate 20 s, `session/new` 30 s,
  `session/prompt` unbounded (runs until the agent finishes or abort).
- Pre-prompt notifications and replay-flagged updates
  (`params._meta.isReplay === true`) are dropped.
- grok-local advertises only the `xai.api_key` auth method and needs no
  `authenticate` round-trip (verified live in earlier work and again by the
  handshake below: `session/new` was not attempted in this probe, but the
  advertised method list is unchanged).

## Raw handshake evidence (2026-11-30)

Raw JSON-RPC `initialize` written to `grok-local agent stdio`, once with
`protocolVersion: 1` and once with `protocolVersion: 2`. Both times the
process answered and exited cleanly on stdin close; no probe processes
were left running.

- Requested `1` → returned `protocolVersion: 1`.
- Requested `2` → **returned `protocolVersion: 1`** (silent downgrade, no
  error). grok-local 0.7.0 does not negotiate v2.
- `agentCapabilities` returned (identical both times):
  `loadSession: true`; `promptCapabilities: { image: false, audio: false,
  embeddedContext: true }`; `mcpCapabilities: { http: true, sse: true }`;
  `sessionCapabilities: { list: {}, resume: {}, close: {} }`; `auth: {}`;
  `_meta`: `x.ai/fs_notify`, `x.ai/hooks` (blocking events
  `pre_tool_use`/`stop`/`subagent_stop`), `x.ai/capabilities.toolOverrides`.
- `authMethods`: `[{ id: "xai.api_key" }]` only;
  `_meta.defaultAuthMethodId: "xai.api_key"`, `agentVersion: "1.0.45"`.
- Nothing in the response mentions v2 concepts: no `messageId`, no
  background-work capability, no per-item cancel capability, no
  `replay_complete`, no idempotency support.

## ACP v2 feature matrix — grok-local 0.7.0

| v2 feature (Preview 2026-11-20) | grok-local 0.7.0 | Evidence |
|---|---|---|
| Negotiates protocolVersion 2 | **No** | initialize with `protocolVersion: 2` returned `1` |
| Prompt returns `messageId`, prompt doesn't own the turn | **No** | v1 negotiation only; desktop client reads only `stopReason` from the prompt response. Client now *tolerates and surfaces* a `messageId` if one ever arrives (see Groundwork) |
| Background-work list in state updates | **No** | Not in capabilities or handshake; no `state_update`/`background` observed. Client now surfaces the list if present |
| Per-item cancel (`tool_call/cancel`, `terminal/cancel`) | **No** | No cancel capability advertised; only whole-turn abort (SIGTERM / AbortSignal) exists client-side today |
| `paused` tool-call status | **No** | Not advertised; statuses are v1 set. Client now forwards paused updates to `onToolUpdate` instead of dropping/misreading them |
| Subagents as child sessions (`subagent_update`, own `sessionId`) | **No — vendor extension instead** | grok-local exposes subagents via `x.ai/session_notification` `subagent_spawned`/`subagent_finished` and `spawn_subagent` tool calls — already mapped by the desktop client to `GrokAcpSubagentEvent`. That is not the v2 child-session model |
| `replay_complete` marker on resume | **No** | Not advertised; client drops replay-flagged updates via `_meta.isReplay`. Client now recognises a `replay_complete` session update if one arrives |
| Idempotency keys on `session/prompt` | **No** | Not advertised; client does not send one |
| WebSocket ACP transport | **Partial / unrelated** | `agent serve` offers a WebSocket server (default `127.0.0.1:2419`, secret auth) — a grok transport, not an ACP v2 remote transport (v2 Preview explicitly excludes remote transports) |

Unknown = nothing above: every row was settled by the handshake, `--help`
output, or the client source. Rows marked No are "not exposed", not
"proven impossible in the binary" — a future CLI release can change them,
which is what the probe snapshot below is for.

## Groundwork shipped with this document (client tolerance, no fake v2)

In `packages/desktop/src/main/grok-acp.ts` (+ tests in `grok-acp.test.ts`):

Already true before this change (now covered by tests): unknown
notifications and unknown `sessionUpdate` kinds were silently ignored;
unknown tool-call statuses reached `onToolUpdate` unfiltered.

Added:

- `GrokAcpProbe` + `acpProbeFromInitialize()`: every run now records the
  negotiated `protocolVersion`, the raw `agentCapabilities`, and the auth
  method ids; delivered via the new `onProbe` callback and on
  `GrokAcpResult.probe`. This is the inspectable surface — when a future
  CLI negotiates v2, the probe result changes and this matrix can be
  re-run against evidence instead of memory. (Deliberately not wired into
  the Health/IPC surface: the Phase 1 health panel reads other main-process
  status, and adding an IPC channel for a per-run value was not low-risk.)
- `promptMessageIdFromResult()`: a prompt response carrying `messageId`
  is surfaced on `GrokAcpResult.messageId` instead of being dropped.
- `backgroundWorkFromUpdate()` + `onBackgroundWork`: a `background` /
  `backgroundWork` list on any session update is surfaced to the caller;
  other state on the same update is still processed.
- `replay_complete` session updates invoke `onReplayComplete`.
- `tool_call` updates that carry a `status` (e.g. v2 `paused`, via
  `isPausedToolUpdate()`) are also forwarded to `onToolUpdate`; previously
  only the title reached a callback.

No behaviour changes for a v1 agent: all new fields are additive and all
new callbacks are optional.

## When the CLI moves to v2 — what to build then

1. Re-run the raw handshake with `protocolVersion: 2`; only when the agent
   returns `2` should the client send v2 params. Update this matrix from
   the new `agentCapabilities` (the `onProbe` snapshot makes this a diff).
2. Prompt lifecycle rework (the big one): `session/prompt` becomes an
   acknowledgement returning `messageId`; turn completion moves to idle
   `state_update`s. `runGrokAcp`'s "await prompt, then finish" shape, the
   run registry, and the gateway broker all assume the v1 shape — redesign
   them together, and apply it to `packages/gateway/src/acp.ts` too (or
   unify the two clients first; keeping two hand-rolled clients is how
   they drift).
3. Send an `idempotencyKey` per prompt attempt and reuse it on retry.
4. Per-item cancel UI: wire `tool_call/cancel` / `terminal/cancel` only
   for items advertising `capabilities.cancel`; keep `session/cancel` /
   abort for foreground work.
5. Render the `background` list (already surfaced via `onBackgroundWork`)
   and the `paused` status in the tool-call UI.
6. Child sessions: replace/augment the `x.ai` subagent mapping with v2
   `subagent_update` child sessions keyed by their own `sessionId`.
7. Resume: use `replay_complete` instead of the `_meta.isReplay` heuristic
   to separate replayed history from live updates.
