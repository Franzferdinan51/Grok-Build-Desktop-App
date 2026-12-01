# DeepSeek Harness study — what GBD borrows, what it doesn't

Ordered by Duckets 2026-11-30 23:25 ET: *"look at deepseek harness
github and use that to help make it more like that but keep it based on
grok-local ect"*. Executed under his standing discretion grant ("do
whatever is the best for the app").

**Hard boundary, restated:** Grok Build Desktop stays based on
grok-local. The CLI remains the engine — ACP transport,
`~/.grok-local`, the SystemOne/D1 decision layer, LM Studio serving,
offline-first. This study borrows the harness's *patterns and feel* —
how an agent loop is presented and handled — and nothing else. No
engine swap, no vendored DSH code, no DeepSeek API dependency. Anything
that would require changing the engine is listed as
**not applicable — engine-level** rather than implemented.

## Identification — which repo is "the DeepSeek harness"

**Chosen: [`deepseek-ai/deepseek-harness`](https://github.com/deepseek-ai/deepseek-harness)**
— the official DeepSeek Harness (`dsh`).

| Fact (GitHub API, 2026-11-30) | Value |
|---|---|
| Owner / name | `deepseek-ai/deepseek-harness` |
| Description | "DeepSeek Harness: Everything is a Plugin." |
| Stars / forks | 289,352 / 36,218 |
| License | MIT |
| Created | 2026-08-13 (launched that day, per DeepInfra's review) |
| Last push | 2026-11-28 |
| Language | TypeScript |
| Current release line | v0.2.1-rc.x, developer preview |

Why it is the match:

- It is *the* agent harness by name and by role: an open-source agent
  runtime from DeepSeek AI — session loop, tool orchestration,
  permissions, compaction, subagents — with the model swappable
  underneath ("less a product than a chassis", DeepInfra's review).
- It ships the same product shape as GBD: a **desktop app that is an
  Electron shell around its web client**, plus web/headless/ACP/SDK
  profiles. Its web client is therefore the closest comparable surface
  to GBD's renderer: same job (present one agent's work to one human),
  same constraints.
- It even speaks ACP (its `acp` profile), the same protocol family GBD
  uses to drive grok-local — the pattern transfer is not forced.

Alternatives considered and rejected:

- **`Hmbown/DeepSeek-TUI`** — a third-party Rust terminal agent for
  DeepSeek models; its README disclaims affiliation with DeepSeek. A
  fine TUI, but it is not "the DeepSeek harness", and its surface is a
  terminal, not a desktop shell.
- **`qiz029/dscode`** — a coding-agent workbench *built on top of*
  DeepSeek Harness (it pins DSH as its runtime). Derivative, not the
  harness itself.
- **DSH plugin TUIs** (`DanielOu1208/deepseek-harness-tui`,
  `ccch1mneyyy/dsh-TUI`) — terminal front-ends for the official
  harness; they confirm the identification (both describe the official
  runtime as the thing that "owns the agent loop, models, tools,
  permissions, sessions, checkpoints, compaction") but are not the
  source to study.

## What DSH is, in one paragraph

DSH is built on Cordis, an everything-is-a-plugin framework: the model
adapter, tool registry, session log and the agent loop itself are
plugins composed per *profile* (web, headless, acp, sdk). Sessions are
durable event logs; the client folds the event stream into stable,
keyed conversation *nodes* per view target (Chat and Trajectory are
two targets over the same stream), and presentation rules — grouping,
folding, summaries — live in the client, specified to an unusual
degree of precision in `packages/client/ui-chat`. That precision is
what this study mines: DSH's feel comes less from visual design than
from a ruthlessly specified *reading model* for agent work.

## Pattern catalog

Each pattern: what it is, where the evidence lives in the DSH repo,
whether it applies to GBD, and the concrete GBD change it implies.
GBD's current state is described as of main `679b8dc` (post-redesign).

### P1 — Process grouping with activity summaries

**What:** Within one turn, adjacent reasoning and tool calls collect
into a *process group*. Replies break groups; tool-category changes do
not. The group's header is a generated summary, not a list: tool names
classify into categories (`read`, `search`, `edit`, `commands`,
`code`, `webSearch`, `webFetch`, `subagents`, `plan`, `questions`,
`tools`, `context`) with **running and closed verb forms** — a live
group reads "Reading files", a finished one "Read files". A closed
header names its top three categories ("Read files and ran
commands"); a running header names the *live* category plus one line
of detail taken from the running call's arguments by a fixed field
priority (`title, description, …, command, …, file_path, path, …`),
whitespace-collapsed and capped at 160 characters. Counts count calls,
never successes.
**Evidence:** `packages/client/ui-chat/src/client/conversation-nodes/README.md`
— "Process grouping", "Activity summaries", the tool-name
classification table and the detail-field priority table.
**Applies to GBD? Yes — this is the core borrow.** GBD renders one
expandable row per tool call (with ×N aggregation for consecutive
identical calls) and a labelled thinking block; a 40-call turn is a
40-row wall.
**GBD change (DSH-2):** group consecutive thought/tool/phase entries
in an assistant message into process groups; header = category summary
in DSH's tense style, built from the ACP tool kinds GBD already
receives (`read`, `edit`, `delete`, `move`, `search`, `fetch`,
`execute`, `think`, `switch_mode`, `other` — ACP kinds map onto DSH
categories directly); live group header shows the running category +
latest tool detail. Pure module + tests, in the style of
`transcript-events.ts`.

### P2 — Whole-turn folding + the completed-turn footer

**What:** When a turn closes, its whole process range becomes
foldable behind one turn control labelled with the outcome —
"Completed in 1m 23s". Replies stay outside the fold and visible.
Failed or stopped turns **never** auto-fold (the evidence stays in
your face). A turn with an intervening human input loses whole-turn
folding and keeps per-group disclosure instead.
**Evidence:** ui-chat README — "Whole-Turn folding" rules table;
`groupTree` positions (`turn` nodes such as the completed-turn footer
stand outside the fold).
**Applies to GBD? Yes.** A GBD "turn" is one assistant message (one
prompt → one run); its process entries can fold the same way, with
text replies kept visible. GBD has no mid-turn human input inside a
run (steering arrives as the next prompt), so the intervening-input
exception does not arise.
**GBD change (DSH-2):** completed assistant messages render their
process groups collapsed behind a turn footer — duration (usage
event's `durationMs` when present, else client-measured run time) —
with replies rendered in place. Failed turns (an `error` entry) stay
expanded.

### P3 — Work-details density modes + collapse timing

**What:** Settings → General → **Work details**: Compact / Standard /
Detailed / Verbose — how much process detail shows by default, from
"headers only" to "everything open, no folding". Beside it,
**Collapse timing** (On completion / On next message — keep the
latest exchange open until you send again) and **Replies after
collapse** (All replies / Final answer only). Three small settings
that together let the user tune exactly how much agent work they look
at. GBD's own UX spec deferred a density setting as a "documented
future option"; DSH is the documentation that it matters.
**Evidence:** ui-chat README — "Display modes" table, "Collapse
timing", "Replies after collapse" (host settings
`ui-chat.transcriptView`, `ui-chat.collapseTiming`,
`ui-chat.foldedReplies`).
**Applies to GBD? Yes, in reduced form.** Four modes plus two more
settings is more surface than GBD needs on day one.
**GBD change (DSH-2):** one persisted setting, **Work details:
Standard / Detailed**, in the Agents toolbar — Standard folds
completed process groups (P2), Detailed keeps them expanded. Compact
and Verbose, collapse timing and replies-after-collapse are recorded
here as the known extension path, not implemented.

### P4 — The live tail indicator

**What:** While a session runs, a session-level indicator sits at the
running turn's tail: elapsed time in whole seconds (tabular numerals,
"Completed in …" wording on close), holding its slot when the turn
ends so the layout doesn't jump, freezing on disconnect and resuming
on reconnect. The reader always knows the agent is alive and how long
this turn has been going.
**Evidence:** ui-chat README — the running-indicator paragraphs under
"Whole-Turn folding".
**Applies to GBD? Yes.** GBD shows "Running" in the status bar and a
Stop button, but the transcript tail itself is silent — a long tool
call looks identical to a hang.
**GBD change (DSH-2):** a "Working · Ns" row at the tail of the
running assistant message, ticking once per second; replaced by the
P2 turn footer when the run ends.

### P5 — Publication cadence: frame-coalesced streaming

**What:** The conversation engine separates *state updates* from
*publication*: high-frequency deltas (streaming text) publish at most
once per **animation frame**; structural or terminal changes publish
immediately. The event fold itself is O(1) per appended event — no
rescans of the window.
**Evidence:** `docs/subsystems/conversation.md` — "publication
controls when changed State is materialized. Use `immediate` for
structural or terminal changes, `animation-frame` for high-frequency
visible deltas"; the window-update-paths table.
**Applies to GBD? Yes.** GBD's Agents window applies every ACP chunk
straight into React state (`appendLog` → `setLive`), so a fast local
model re-renders the transcript — and re-parses the whole streaming
message's Markdown — per token chunk.
**GBD change (DSH-3):** batch transcript state flushes from the event
path through a `requestAnimationFrame` coalescer: the live log stays
the source of truth in the ref; React state publishes at most once
per frame. Structural actions (open thread, new chat, send) stay
immediate. Coalescer is a small testable module with an injected
scheduler.

### P6 — Reasoning is process content, previewed by its first line

**What:** Reasoning folds into process groups like tool calls; an
individual reasoning block starts collapsed **even while streaming**,
and its settled preview is the first line of its latest paragraph.
Only non-blank reasoning produces a row.
**Evidence:** ui-chat README — process grouping (reasoning rows) and
the reasoning-preview rules.
**Applies to GBD? Mostly already.** GBD renders thinking as a
collapsed block labelled with its first line (`firstLinePreview`) —
the same instinct. The change is only that thinking joins process
groups (P1) instead of standing as separate rows between tool calls.
**GBD change:** folded into DSH-2's grouping; no separate PR.

### P7 — Approval attaches to the tool call it is about

**What:** An approval request deliberately does **not** carry a copy
of the tool arguments. It carries the `callId` of the already-streamed
tool call, and the UI attaches the prompt *to that tool call's row* —
one rendering of the action, decided in place. Outcomes are a closed,
fail-closed vocabulary (`allowed-once` / `rejected` / `cancelled` /
`unavailable`); a per-session policy (`ask` / `never`) is itself
logged state.
**Evidence:** `docs/subsystems/approval.md` — "an answerer attaches
the prompt to the already-streamed tool call through `callId` instead
of rendering a second copy that could drift".
**Applies to GBD? Yes, the presentation half.** GBD's permission card
floats above the composer and says only the request title — while the
ACP permission request already carries the `toolCall` payload
(`GrokAcpPermissionRequest.toolCall`) that the renderer ignores. The
policy half (`ask`/`never` as session state) belongs to grok-local's
permission modes — engine-level, not borrowed.
**GBD change (DSH-5):** the permission card names the action it is
deciding — tool summary (name + target) parsed from the request's
`toolCall` with the existing `summarizeToolUpdate` machinery — so the
human approves a specific visible action, not a title string.

### P8 — Context pressure, honestly labelled

**What:** A token meter projects context occupancy for display:
`pressureTokens` = the provider-reported prompt size of the most
recent request; `projectedTokens` = that anchor plus a heuristic
reprice of what the surface gained or lost since (so the meter reacts
the moment compaction lands, before any new request reports usage);
`contextWindow` = the route's capacity. The doc is explicit that the
fields are *not* one atomic observation — a user-facing reference,
not a billing input.
**Evidence:** `docs/subsystems/token-meter.md` —
`ContextPressureProjection` and its rationale comment.
**Applies to GBD? Yes.** GBD's inspector shows "Last usage" as text
(tokens in/out · duration) with no relation to the model's context
size, even though the model picker already knows each model's
`contextLength` and the usage event carries prompt tokens.
**GBD change (DSH-4):** the inspector gains a context meter — a
progress bar of last-prompt tokens against the selected model's
context length, labelled as the last measured prompt (e.g. "Context —
last prompt 45k of 256k"), absent when either number is unknown. Pure
helper + tests.

### P9 — Compaction as a visible checkpoint

**What:** Compaction replaces a span of history with one summary node
(a "checkpoint"); the client recognizes checkpoint sources and the
pressure meter (P8) drops the moment it lands. Failed attempts stay
visible in the log rather than vanishing.
**Evidence:** `docs/subsystems/compaction.md` — the
`compaction/start|summary|end` lifecycle and
`compactCheckpointSource` recognition.
**Applies to GBD? Presentation only, conditionally.** Compaction
itself is the engine's job — grok-local owns its context, and whether
it compacts (and what it reports over ACP) is not GBD's to change:
**the mechanism is not applicable — engine-level.** If/when grok-local
surfaces a summary or checkpoint event, GBD should render it as a
divider row ("Context compacted — earlier work summarized") instead
of a text blob; GBD's event mapping currently has no such kind, so
this is recorded as a watch item, not a PR in this pass.
**GBD change:** none in this pass; noted in the addendum.

### P10 — Reading reminders: unread is a state, not a memory test

**What:** The host tracks, per session, the latest completed turn and
the turn each client has acknowledged reading. A session is *unread*
when its latest ended turn exceeds the acknowledged one — including a
flag for "that turn failed". Opening the session in the focused view
acknowledges it; users can also mark unread manually. Reading state
never touches model history.
**Evidence:** `docs/subsystems/web-client.md` — "Reading reminders",
`SessionReadState` / `SessionReadAction`.
**Applies to GBD? Yes, client-side.** GBD's sessions list shows a
Running dot and relative time, but a session that finished (or failed)
while you were looking elsewhere looks identical to one you already
read — and GBD sessions complete outside the Agents window too
(scheduled runs, the gateway). GBD has no host read-state service, so
the renderer keeps the marks itself (per session id, the
`updatedAt` last seen), persisted through the existing UI store.
**GBD change (DSH-6):** sessions with unseen completions get an
unread dot + stronger title; opening a session marks it read; a
completion that ended in failure keeps a failure tint on the dot.

### P11 — Pin and archive in the session list

**What:** Workspaces keep ordered `pinned` and `archived` session id
arrays. Pinned sessions hold their place; archived sessions render
grayed, are hidden by default (filter: default / shown / archived
only), and can't open until unarchived from the row or a search
result.
**Evidence:** `docs/subsystems/web-client.md` — Workspaces /
`ArchivedFilter`.
**Applies to GBD? Partially, already.** GBD summaries already carry a
`pinned` flag (rendered as "· Pinned"). Archiving has no backing
store field today and the list is capped at 40 summaries — a real
archive needs a main-process store change. **Deferred**: recorded
here as the direction if the sessions list outgrows recency order;
not in this pass.

### P12 — Trajectory: a second view over the same stream

**What:** Chat is one *target*; Trajectory is another — the same
events assembled into a trace view (steps, timing, tool detail) for
inspecting how a turn actually executed. Neither target shares the
other's display model.
**Evidence:** `docs/subsystems/conversation.md` (targets),
`docs/subsystems/web-client.md` (ui-chat vs ui-trajectory).
**Applies to GBD? Not in this pass.** GBD's Runs view already offers
an event tail for finished runs, which covers the audit use at lower
cost. A live Trajectory tab inside Agents is a larger build;
recorded as a candidate, not scheduled.

### P13 — Content opens beside the conversation

**What:** The web client's right sidebar is a per-session docking
surface: file links in the transcript, tool-row line references and
tree rows all open content *beside* the conversation by address, in
tabs that dedupe (same address → reveal the existing tab, with a
one-time glow).
**Evidence:** `docs/subsystems/sidebar-right.md` — addresses,
`openResource`, reveal semantics.
**Applies to GBD? The slice, not the system.** GBD's Workspace and
Agents are separate sections; a docking engine is out of scope. The
borrowable slice — a tool row that names a file should offer "open
in Workspace" — needs cross-section state the shell store already
carries for other actions. **Deferred** behind this pass's
presentation work; recorded as a candidate.

### P14 — Plan mode as explicit, reviewable state

**What:** Plan mode is logged per-agent state; leaving it requires
presenting a complete markdown plan for user review through the
questions seam — approve, or keep-planning *with the user's feedback
carried back to the model as the failure reason*.
**Evidence:** `docs/subsystems/plan.md` — `exit_plan_mode` review
semantics.
**Applies to GBD? No — engine-level.** grok-local owns plan state and
its plan tool; GBD already renders plan events as a checklist. The
review loop, if it ever exists, arrives through ACP as a permission/
elicitation the renderer answers. Noted, not implemented.

### P15 — Structured questions, not chat roulette

**What:** When the agent must ask the user something, it asks through
a questions seam: option cards with a declared presentation intent,
timed questions, and late-reply handling — not a paragraph the user
must parse and answer in prose.
**Evidence:** `docs/subsystems/user-questions.md`.
**Applies to GBD? Not today.** ACP elicitation support in grok-local
is the precondition (the ACP v2 readiness work found grok-local
0.7.0 is v1-only). **Not applicable — engine-level precondition
missing.** Recorded so the pattern is on file when the protocol
moves.

### P16 — A real shortcuts system

**What:** Every command declares its bindings per device profile in
one catalog shared by menus, tooltips and a shortcut reference;
users can rebind, and conflicts are checked across the catalog.
Fixed sequences exist too — e.g. the double-Escape stop (two Escapes
within 500 ms stop the turn; one Escape only closes what's open).
**Evidence:** `packages/client/shortcuts/README.md`;
`packages/client/ui-shortcuts/README.md`.
**Applies to GBD? The stop sequence, yes; the catalog, not yet.**
GBD has three fixed shortcuts (⌘K, ⌘B, ⌘.) and no in-app reference.
Rebinding infrastructure is disproportionate for three commands.
**GBD change (DSH-5):** the double-Escape stop in the composer —
Escape once closes the mention list (as today); Escape twice within
500 ms while a run is live cancels it, mirroring DSH's stop
sequence. A shortcuts reference is deferred until GBD has enough
commands to need one.

### P17 — Steering is not queuing

**What:** DSH distinguishes *steering* (input admitted into the
running turn at its next step) from *queued* prompts (next turn).
The transcript shows steering in place, in order, and a woken turn
carries a labelled trigger notice (schedule, job, subagent, webhook…)
naming what woke it.
**Evidence:** ui-chat README (input positions, trigger titles);
`docs/user/session-control.md` (a running recipient receives a
message as steering at its next input opportunity).
**Applies to GBD? No — engine-level semantics.** Whether a prompt
steers or queues is grok-local's admission decision; GBD's composer
queues because its ACP runs are one-prompt turns. The *presentation*
half (trigger notices) has no GBD data source today — scheduled runs
arrive as ordinary sessions. Noted, not implemented.

### P18–P20 — Not applicable, for the record

- **Everything-is-a-plugin / profiles (Cordis composition)** — DSH's
  architecture, not a feel pattern; GBD's shell has its own extension
  surfaces (Extensions hub, gateway). Engine/framework-level.
- **Session title generation as a host service**
  (`docs/subsystems/session-title.md`) — GBD cleans raw first-prompt
  titles client-side (`cleanSessionTitle`); model-generated titles
  are an engine service. Not applicable.
- **Subagent conversations as addressable tabs**
  (`sidebar-right.md`, `subagentchat`) — GBD's main process receives
  ACP subagent notifications (`GrokAcpSubagentEvent`) but the React
  renderer does not surface them yet. A real gap, but it is a
  feature build, not a feel borrow; recorded as a candidate next
  pass, behind P1–P10.

## The GBD change plan (this pass)

Stacked PRs, each CI-green on macOS + Windows before merge, building
on the shipped redesign (grouped SideNav, PanelHeader, transcript
cards) rather than replacing it:

| PR | Contents | Patterns |
|---|---|---|
| DSH-1 | This study | — |
| DSH-2 | Transcript process groups + activity summaries, turn footer, live "Working · Ns" tail indicator, Work-details (Standard/Detailed) toolbar setting | P1, P2, P3, P4, P6 |
| DSH-3 | Frame-coalesced streaming publication in the Agents event path | P5 |
| DSH-4 | Context pressure meter in the inspector | P8 |
| DSH-5 | Permission card names the tool call it decides; double-Escape stop in the composer | P7, P16 |
| DSH-6 | Session unread markers (client-side reading reminders) | P10 |
| DSH-7 | MODERNIZATION.md addendum: borrowed / deliberately not / verdicts | — |

Explicitly **not** in this pass: density Compact/Verbose modes and
collapse-timing settings (P3 extension path), compaction surfacing
(P9, no data source yet), archive (P11), Trajectory tab (P12),
open-beside-conversation (P13), subagent surfacing (P20). Each is
recorded above with its reason, so a future pass can pick it up
without redoing the study.
