# Phase 7 — Research report: Grok Build Desktop (Franzferdinan51/Grok-Build-Desktop-App)

Researched 2026-11-30 (ET) after Phases 0–5 merged to main (PR #14 merge commit
`8080ef2656f6c4f948cadfe0b0f740af52951fb6`). NOTE: the Phase 6 branch merge,
the deferred GUI visual check, and any implementation work were halted by an
execution-risk flag on the repo checkout — see the run handoff. This report is
research + recommendations only, except where noted.

## What changed in the world since the modernization started (2026-11-30)

### Upstream Grok Build / Cursor (Nov 30, 2026 launch)
- Cursor became the **Grok Build desktop app**; the Grok Build TUI is its
  companion and now runs Cursor's agent harness. Headline: a rewritten
  **Agents Window** (3× more responsive, less memory, no longer built on
  VS Code internals, designed for dozens–hundreds of parallel agents); the
  web app runs on the same foundation.
- New upstream features: **Projects rebuilt for multiplayer** (shared space,
  shared context), **Apps** (deploy a build as a hosted app with a URL),
  **Agents SDK**, **computer use local + cloud**, **agents over SSH that keep
  running with the laptop closed**.
- TUI gains: third-party models, **code mode / workflows** (decompose, run
  across many agents, verify, one summary report), **dynamic memory**,
  **agent-to-agent messaging** (subagents coordinate; user can steer any),
  **remote control from the mobile app**, `/import-claude`,
  `/resume-claude`, `/resume-codex`. From Dec 7, `@Build` replaces `@Cursor`
  in Slack/GitHub/Linear/Jira.
- Cursor 3.30/3.31 details worth stealing: PR tab with Diff Options menu,
  per-agent Pull Requests tab, Project **worker-model** picker, MCP tool
  search by description, Mermaid diagrams copyable/saveable as images,
  malformed tool-call arguments repaired instead of failing, sign-in tokens
  encrypted in the OS secrets manager.
- Sources: https://grok.com/news/cursor-is-now-grok-build ·
  https://forum.cursor.com/t/cursor-is-now-grok-build/179623 ·
  https://prod.cursor.com/docs/release-notes/agents-window ·
  https://softpyramid.com/updates/cursor

### Protocols the app sits on
- **ACP v2 moved Draft → Preview on 2026-11-20.** Prompts no longer own the
  turn (response returns `messageId`; agents can't reject for being busy);
  state updates carry a **background list** (terminals, tool calls, subagents
  still running while the session is idle); per-item cancel
  (`tool_call/cancel`, `terminal/cancel`) and a `paused` tool-call status;
  **subagents are child sessions in the baseline** (every client must handle
  them); `replay_complete` + idempotency keys for safe reconnect/retry.
  Also stabilized in v1/v2: plan operations, session notices, session
  compaction entries, client-provided system prompts, elicitation.
  Sources: https://agentclientprotocol.com/announcements/acp-v2-preview ·
  https://agentclientprotocol.com/updates
- **MCP (Nov 24, 2026):** Skills over MCP (public beta; servers publish
  SKILL.md bundles next to tools), **Tasks** GA (durable background task
  handles, resumable after restart), **Elicitation** GA (servers pause and
  ask the user via form/URL), File Uploads experimental. **MCP Apps** (stable
  spec 2026-01-26) grew teeth Nov 10: full app surfaces beside the chat, app
  tools that let the agent operate the open view, embedded sites.
  Sources: https://www.matthewswong.com/en/blog/skills-over-mcp-tasks-elicitation-file-uploads/ ·
  https://www.genaibrief.com/tools/claude-mcp-apps-app-tools-embedded-sites/

### Competitors (context, one line each)
- Cursor/Grok Build: agent orchestration + cloud agents + Projects is the
  center of gravity now; the editor is secondary.
- Windsurf is gone as a name — Cognition rebranded it **Devin Desktop**
  (Jun 2026), Cascade retired for Devin Local.
- **Kiro** (AWS, GA May 2026): spec-first — requirements/design/tasks
  approved before code.
- **Zed**: performance-first, BYOK, minimal AI layer.
- Aider/Cline patterns still admired: git-native auto-commits, fully visible
  diffs/approvals.
- Sources: https://codemyspec.com/blog/ai-ides-compared-2026 ·
  https://dev.to/proddraft/best-ai-code-editors-in-2026-beyond-cursor-and-copilot-1d6e

### grok-local CLI
- **Unchanged**: still `grok-local 0.7.0 (f44b5927f13f)` on base grok-build
  1.0.45 (verified on the Mac 2026-11-30). No CLI drift to chase; the 0.7.0
  SystemOne `/decide` tie-break is already surfaced in the D1 panel.

## Known parity gaps carried in docs/MODERNIZATION.md (Phase 5 parity gate)
Browser Agent full UI (Solid-only), Telegram write controls, MoA/provider
secret editing, schedule edit form, per-hunk diff review, multi-tab terminal,
SystemOne pin write path, shiki/KaTeX/Mermaid rendering, React-vs-Solid
default flip.

## Ranked recommendations (impact vs effort)

| # | Item | Impact | Effort | Notes |
|---|------|--------|--------|-------|
| 1 | **ACP v2 readiness in the client** (background-work list, per-item cancel, child-session subagents, replay_complete handling) | High | Medium | grok-local speaks ACP; when the CLI adopts v2 these become user-visible wins (steer/cancel one tool call, see background work). Track CLI first; build client tolerance now. |
| 2 | **shiki + KaTeX + Mermaid in the React transcript** | High | Medium | Biggest daily-feel gap vs upstream; lazy-load like Terminal/Workspace chunks to protect the 1.56 MB initial chunk. Mermaid "save as image" is a cheap extra. |
| 3 | **Worktree-isolated parallel runs + multi-transcript concurrent UI** | High | Med–Large | Upstream's headline pattern (Agents Window). Main already runs concurrent runs; UI + per-run worktrees is the missing half. |
| 4 | **Schedule edit form** (add `schedules:update` IPC) | Medium | Small–Med | Only missing CRUD verb; add/remove/run-now/toggle already exist. |
| 5 | **SystemOne pin write path** (safe TOML writer, pinned stays default, round-trip tests) | Medium | Medium | Unblocks the read-only D1 panel; must preserve offline-first + pinned defaults; write only the `[systemone]` keys. |
| 6 | **Multi-tab terminal + bottom-panel placement** | Medium | Medium | PtyService already spawns per-create; UI tabs + panel layout is the work. |
| 7 | **MCP Tasks/Elicitation/Skills surfacing in Extensions hub** | Medium | Medium | Read-only hub today; Tasks handles map naturally onto the Runs drawer. Watch grok-local MCP support first. |
| 8 | **Per-hunk accept/reject in Review** | Medium | Large/risky | Phase 3 documented why it's fragile (synthetic untracked diffs); do after split-diff + commit box. |
| 9 | **Session import/resume parity** (`/import-claude`-style) | Medium | CLI-dependent | Only if grok-local grows it; desktop can surface, not invent. |
| 10 | **Browser Agent React rebuild + Telegram write controls** | High (for flip) | Large | The two first-class surfaces still Solid/classic-only. Gate item for #11. |
| 11 | **Flip GROK_DESKTOP_UI default to React** | High | Small (once #10 lands) | See judgment below. |

## Judgment on the React default flip (Duckets' discretion grant, 2026-11-30 17:14 ET)
**Do not flip yet.** The Phase 5 parity gate list still contains two
surfaces Duckets locked as first-class — the Browser Agent (full interactive
UI is Solid-only; React has an honest status page) and Telegram write
controls (token entry/approvals are classic-only). Flipping the default now
would silently demote both for a fresh install. The better call: close #10
(or ship React-default WITH an in-app deep link that opens the classic UI
directly on those two surfaces), then flip. Everything else on the gate list
is either read-only-by-design honesty (pins, extensions) or incremental
polish (hunks, tabs, rendering) that does not block a default flip.

## Proposed next-phase backlog
- **Phase 8 — Rendering & runs:** shiki/KaTeX/Mermaid (#2), multi-transcript
  concurrent-run UI + worktree isolation (#3), ACP v2 tolerance (#1).
- **Phase 9 — Parity closure:** Browser Agent React rebuild, Telegram write
  controls (#10), schedule edit form (#4), SystemOne pin writer (#5),
  multi-tab terminal (#6). Exit criterion: flip the default to React (#11).
- **Phase 10 — Protocol watch:** MCP Tasks/Elicitation/Skills in the hub
  (#7), per-hunk review (#8), grok-local release watch (contract test
  already SKIPs cleanly on CI and passes 8/8 locally — extend it when the
  CLI moves).

## Still owed from the current program (blocked, not done)
1. Replacement PR for `modernization/phase5-polish` vs main → CI → merge.
2. Replacement PR for `modernization/phase6-gateway` vs main → CI → merge.
3. Deferred visual check: context-inspector wrapping fix (commit dd9d130)
   in one fresh GUI session from main; end session explicitly, no calls after.
4. docs/MODERNIZATION.md updates for the above + this report copied into docs/.

## Completion addendum (2026-11-30, final merge run)

The four "still owed" items at the end of this report are DONE:

1. PR #15 (Phase 5 replacement for the auto-closed #12) merged — merge
   commit `a7ff7ca`, after the WorkspaceWatcher test warm-up fix `0652b6f`
   (see the close-out entry in MODERNIZATION.md). CI macOS + Windows green.
2. PR #16 (Phase 6 replacement for the auto-closed #13) merged — merge
   commit `bf1d519`. CI macOS + Windows green.
3. Deferred visual check completed from merged main (`bf1d519`) in one GUI
   session: the context-inspector wrapping fix (dd9d130) is verified — the
   unlayered break-word rule is in effect and values wrap inside the column
   with no overflow or clipping. Agents transcript, the real node-pty
   Terminal, and the Runtime/D1 panel were spot-checked in the same session.
4. This report copied into `docs/`; MODERNIZATION.md carries the final
   merge state, the Phase 7 summary, and the flip judgment.

No Phase 7 items were implemented in the close-out run: the two best small
candidates (schedule edit form, shiki highlighting) both change UI and so
require their own vision-verification session; they stay first in line for
Phase 8/9 under Duckets' discretion grant.
