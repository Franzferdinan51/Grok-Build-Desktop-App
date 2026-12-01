# Modernization program — Grok Build Desktop

Started 2026-11-30 at Duckets' order ("do it all"), following the audit plan in
`~/workspace/grok-build-desktop-modernization/PLAN.md` (Juno workspace).
Branch: `modernization/react-acp`. Target CLI: **grok-local** (local-grok-cli),
never upstream xAI `grok`.

## Decisions (locked 2026-11-30)

- Renderer migrates SolidJS → **React 19 + Astryx** (neutral theme, dark + light).
- Telegram / MoA / Browser Agent stay first-class surfaces.
- App name stays "Grok Build Desktop" for now.
- macOS ships **unsigned** with a documented install path until signing
  secrets (`MAC_CSC_LINK` / `MAC_CSC_KEY_PASSWORD`) are configured.
- Offline-first: no xAI login, telemetry, or remote-fetch paths may be
  (re)introduced. `model_selection` stays pinned by default.

## Phase -1 — re-baseline (2026-11-30)

### Single source of truth
- Canonical checkout: `~/Projects/Grok-Build-Desktop-App` (fresh clone of
  GitHub `main`, HEAD `39c900e`, v0.2.37).
- Archived, not deleted: `~/Projects/Grok-Build-Desktop-App-work-archive-20261130`
  (0.2.3) and `~/work/grok-build-desktop-archive-20261130` (0.2.37).

### PR triage
| PR | Disposition |
|---|---|
| #6 fix/acp-stability | merged (already) |
| #5 feat/subagent-inspector-polish | merged (already) |
| #3 feat/desktop-github-updater | merged (already) |
| #4 release v0.2.38 | **closed** — release shipped off the branch 2026-08-18 (tag `v0.2.38` = `a01292f`); PR stayed unmerged over missing signing secrets; superseded by this program |
| #2 fix/grok-plan-mode-compat (draft) | **closed** — superseded by #6; unique commit `402e670` (plan-mode contract test) |
| #1 codex/release-v0.2.38 | **closed** — duplicate of #4; unique commit `812d491` |

### Branch triage
Deleted (remote): `Omarchy` (0 unique commits), `codex/release-v0.2.38`,
`fix/grok-plan-mode-compat`, `fix/acp-stability`, `feat/subagent-inspector-polish`,
`feat/desktop-github-updater` (all merged via PRs #3/#5/#6).
Kept: `release/v0.2.38` (source of the CI packaging fixes `a01292f`, `d2727d4`,
to be cherry-picked), `feature/port-minimax-zero-duckhive` (unmerged feature work).

### CI diagnosis (Smoke run 32196022690, main, 2026-08-18)
Install, typecheck, unit tests, smoke tests, and the Vite build **passed on
both macOS and Windows**. The only failing steps were the electron-builder
packaging steps ("Package macOS/Windows updater artifacts"). Root cause and
fix are recorded in the Phase -1 commit that repairs `smoke.yml`.

### CLI contract test
`packages/desktop/scripts/cli-contract.mjs` (`pnpm test:contract`) — strict
checks against the installed grok-local binary (`version --json`,
`update --check --json`, `models`, `inspect --json`, `agent --help`); skips
cleanly where grok-local is not installed (CI runners). Read-only; never
loads or calls a model.

## Phase log

- Phase -1: DONE 2026-11-30 (commits 3783e10, d413d83). CI root cause found:
  pnpm 9 forwards `--` verbatim, dropping `--publish never`, so electron-builder
  defaulted to onTagOrDraft and failed publishing without a token. Contract
  test passes 8/8 against live grok-local on the Mac and SKIPs on CI runners.
- Phase 0: core DONE 2026-11-30 — resolver retargeted to grok-local
  (GROK_LOCAL_PATH > GROK_BUILD_PATH > ~/.local/bin/grok-local > PATH),
  config home ~/.grok-local (managed model block, session files, skills),
  ACP auth gate removed for grok-local (live probe: authMethods=["xai.api_key"],
  no authenticate round-trip; full ACP run streamed thought+message chunks and
  returned the expected text, stopReason=end_turn), plan/tool-update/usage ACP
  updates now surface as backend events, checkUpdate maps the fork JSON shape,
  ACP is the default transport, typed event contract in packages/types,
  systemone:status IPC (shim health + config pins + last-route evidence).
  Verified on the Mac: pnpm install, typecheck, unit tests 254/254.
  Deferred within program order (recorded, not skipped): node-pty service
  (Phase 3, with the terminal panel), fs watcher + push status hub (Phase 1,
  with the shell), onboard --check panel (Phase 1 settings shell).

- Phase 0/1 scaffold: DONE 2026-11-30 — React 19 + Astryx 0.7.17 scaffold
  committed on this branch. Duckets delegated the Astryx call ("do whatever
  is better", 2026-11-30); Juno approved Astryx (his own pre-planned design
  system, local-astryx skill) over vanilla React. @vitejs/plugin-react pinned
  ^5 (latest wants vite ^8; project vite 7.3.6). astryx init + theme add
  neutral run in packages/desktop (doctor: 22 pass / 0 fail); generated
  src/astryx-themes.ts + AGENTS.md/GEMINI.md agent docs. New renderer at
  src/renderer-react (Theme wrapper, live backend + SystemOne status via the
  existing preload API), built by electron.vite.react.config.ts into
  out/renderer-react, selected at runtime by GROK_DESKTOP_UI=react in
  main/window-factory.ts (Solid stays default). tsconfig.react.json splits
  typechecking (base tsconfig pins jsxImportSource=solid-js; the react vite
  config also forces esbuild jsxImportSource=react). Verified on the Mac:
  build:react OK, typecheck + typecheck:react OK, unit 254/254, contract
  test OK, and the built app launched with GROK_DESKTOP_UI=react
  (window ready, renderer loaded, zero errors in log).

- Phase -1/0 + scaffold MERGED to main 2026-11-30 (PR #7, merge b772a90;
  Smoke CI green on macOS + Windows for the final head 0d839e1).
- Phase 1 shell: DONE (renderer slice) 2026-11-30 on branch
  modernization/phase1-shell. AppShell: 48px activity rail (Lucide icons,
  all 11 sections), collapsible sidebar (Cmd+B) with section nav + projects
  list, status bar fed by one shared poller (grok-local version, SystemOne
  pin/thinking, LM Studio reachability, project/branch; 30s, paused while
  hidden). Command palette (Cmd+K: section navigation + theme actions,
  Enter/Esc), ToastHub (single notify() bus), ErrorBoundary, settings shell
  with appearance (Astryx neutral mode system/light/dark, persisted via
  store IPC) and a Health panel presenting the onboard checks read-only
  (CLI, catalog, SystemOne shim, LM Studio) via the preload API. Real data
  panels already wired: Runs, Skills, Scheduled lists. Remaining sections
  show honest phase placeholders until their phase lands. Verified on the
  Mac: typecheck:react OK, build:react OK, unit 254/254, built app launched
  with GROK_DESKTOP_UI=react (window ready, no render errors).
  Deferred with reason: main-process fs watcher + push status events move
  to Phase 3, where the file tree/git invalidation actually consumes them;
  the renderer status hub covers Phase 1's status-bar requirement.

- Phase 2 Agents Window: FIRST SLICE DONE 2026-11-30 on branch
  modernization/phase2-agents (stacked on phase1-shell). Sessions browser
  (conversations.summaries/get), virtualised transcript (@tanstack/react-
  virtual), structured cards for plan / tool-update / usage / phase /
  error ACP events, thought blocks collapsed, markdown via marked +
  DOMPurify, inline permission cards wired to backend.respondPermission,
  composer with model picker (backend.models catalog) + prompt queue that
  drains on run end, context inspector (workspace/session/model/usage/
  state). Verified on the Mac: typecheck:react OK, build:react OK, unit
  254/254, real launch with GROK_DESKTOP_UI=react, no render errors.
  REMAINING Phase 2 work (not claimed): main-process concurrent runs
  (backend still admits one active run; the queue is the honest bridge),
  persisting React-originated runs back into conversation threads,
  shiki/KaTeX/Mermaid rendering, @-file mentions + image paste in the
  composer, LM Studio loaded-state in the model picker, and deleting the
  Solid chat (only at full parity).

- Vision/computer-use retro-verification (2026-11-30, Duckets' standing
  requirement): launched the built React app on the Mac, drove it with
  computer use and read screenshots with vision. VERIFIED WORKING: shell
  layout (rail/sidebar/status bar), Agents sessions list + session switching,
  transcript rendering (markdown, collapsed Thinking blocks), Cmd+K palette,
  Settings + Health panel, light theme (legible, correct), Runs list.
  DEFECTS FOUND + FIXED same run: (1) LM Studio health/status probed the
  Local Studio *controller* at :8080 and reported Problem — LM Studio is
  :1234; snapshot now carries a real lmStudio probe (/api/v0/models,
  loaded/total counts), Health + StatusBar read it, controller row labelled
  honestly. (2) Context inspector broke words mid-word (Qw/enTest,
  prime-/splash) — break-word CSS for the inspector. (3) Session msg counts
  wrapped mid-token — nowrap. (4) Transcript empty state was one faint hint
  line — centred empty state. (5) Runs rows showed raw prompt scaffolding
  (## Safe host actions…) — titles cleaned to the first user line.
  NOTED for Phase 4: theme picker is three full-width bars; should be a
  segmented control. Computer session ended explicitly per discipline;
  visual re-check of these fixes happens in the next GUI session.

- Phase 2 remainder — LM Studio loaded-state in the model picker
  (2026-11-30, branch modernization/phase2-agents): backend `models()`
  now merges a READ-ONLY `GET http://127.0.0.1:1234/api/v0/models` into
  the catalog as `details[]` (new pure module `main/lmstudio-models.ts`:
  parse + merge + tests). A catalog entry is treated as LM Studio-backed
  when its grok-local `[model.<id>]` table points at 127.0.0.1:1234
  (aliases resolve through the table's `model` id) or its id matches an
  LM Studio id directly. Each detail carries `loaded` (only when LM
  Studio answered — never guessed) and effective context (loaded
  context when loaded, else max/config). React composer select labels
  show a loaded marker and context size. The picker NEVER loads or
  unloads: the only LM Studio call is that GET. Verified: typecheck +
  typecheck:react OK, unit 259/259, build:react OK.

- Phase 2 remainder — React runs persist into conversation threads
  (2026-11-30): when a React Agents run finishes (success, error, or
  cancel — the persist runs in the send path's finally), the window
  saves the full transcript through the existing `conversations.save`
  IPC into the same store the Solid UI uses, so the run appears in the
  sessions browser with its messages. Pure builder
  `renderer-react/thread-persist.ts` (+ tests; `test:unit` now also
  covers `src/renderer-react/*.test.ts`): title from the first user
  line, existing thread metadata/message ids preserved, card-only log
  kinds (plan/tool/usage/phase) stored as text so nothing seen is
  dropped. Verified: typecheck + typecheck:react OK, unit 262/262,
  build:react OK. (Live end-to-end run through the GUI is the
  coordinator's computer-use pass.)

- Phase 2 remainder — concurrent runs in main (2026-11-30): the
  backend's singleton run fields (current process, MoA/ACP abort
  controllers, cancel flag, active-run snapshot) are now per-run
  `RunExecutionState` entries in a `RunRegistry` (new pure module
  `main/run-registry.ts` + tests proving two simultaneous runs and
  independent per-run cancel). `reserveRun` admits concurrent runs;
  `cancel(runId)` cancels one run, the legacy no-arg `cancel()` cancels
  all (Solid UI / Telegram semantics unchanged); `activeRunSnapshot()`
  keeps its legacy shape (oldest active run) and accepts an optional
  runId. IPC `backend:run` events are now stamped with their runId,
  `backend:cancel` / `backend:active-run` accept an optional runId via
  preload, and the React Stop button cancels its own run by id.
  Callers that want singleton behaviour still get it: scheduled tasks
  and the Telegram handler check `isRunning()` before reserving.
  Verified: typecheck + typecheck:react OK, unit 264/264, build:react
  OK. LEFT (documented, not hidden): (1) the crash-recovery journal
  (`activeRunJournal`) is still single-slot — with concurrent IPC runs
  it tracks the most recently started run only; the runs list itself
  records every run. (2) The React window still presents a single
  transcript, so its composer queue stays; multi-transcript switching
  is renderer work for a later slice. (3) Live dual-run verification
  through the GUI belongs to the coordinator's computer-use pass.

- Phase 2 remainder — composer @-mentions + image paste (2026-11-30):
  typing `@` in the React composer opens a workspace-file picker fed by
  the existing `workspace:files` IPC (cached per workspace), filtered
  by the partial path; arrows + Enter/Tab or click inserts `@path `
  (pure logic in `renderer-react/composer-mentions.ts` + tests).
  Image paste is captured into attachment chips with thumbnails — and
  is HONESTLY not sent: grok-local's ACP prompt is text-only
  (`promptParamsForMode` sends a single text part and the initialize
  handshake advertises no image capability), so chips are labelled
  "not sent", a note under the composer says images are held locally
  only, and submitting with attachments raises a toast saying the run
  is text-only. No fake image support. Verified: typecheck +
  typecheck:react OK, unit 268/268, build:react OK.

- Phase 2 remainder: COMPLETE on branch modernization/phase2-agents
  (items: LM Studio loaded-state picker, React run persistence,
  concurrent main-process runs, composer mentions + honest image
  paste). Remaining Phase 2 work overall: shiki/KaTeX/Mermaid
  rendering, multi-transcript concurrent-run UI in React, single-slot
  recovery journal for concurrent runs, deleting the Solid chat at
  full parity.

- Phase 3 item 1 — file tree (2026-11-30, branch modernization/phase3-ide,
  stacked on phase2-agents): new `workspace:tree` IPC backed by
  `listWorkspaceTree` in main/workspace-tools.ts — recursive listing that
  includes directories, reusing the existing confinement rules (ignored
  dirs pruned, symlinks never followed, depth cap 12, 4000-entry cap).
  React Workspace panel is now a real tree: folders expand/collapse,
  file icons by extension (pure `renderer-react/file-tree.ts` + tests),
  git status decorations (letter badges) from the existing
  `workspace:git-changes` IPC, click a file to open it in the editor
  host. Verified: typecheck + typecheck:react OK, unit 272/272,
  build:react OK.

- Phase 3 item 2 — CodeMirror 6 editor tabs (2026-11-30): EditorTabs
  replaced the read-only file view in the React Workspace panel.
  Deps added: codemirror 6 + @codemirror/{state,view,language,commands,
  lang-javascript,lang-json,lang-markdown,lang-css,lang-html,lang-python,
  lang-rust,theme-one-dark}. Tabbed editing with dirty dots (documents
  live in refs — no re-render per keystroke), Cmd/Ctrl+S saves via the
  existing `workspace:write` IPC, breadcrumb path display, language by
  extension (pure `editor-lang.ts` + tests; unknown types edit as plain
  text), oneDark in dark mode / CodeMirror light default in light mode,
  both tied to the shell's Astryx theme mode. The Solid renderer's
  textarea editor is untouched. Verified: typecheck:react OK, unit
  273/273, build:react OK.

- Phase 3 item 3 — Diff Review panel (2026-11-30): Review section is
  now real in the React shell. Per-file list from the existing
  `workspace:git-changes` IPC, unified diff from `workspace:git-diff`
  rendered by a small hand parser (pure `renderer-react/diff-parse.ts`
  + tests: line classification + +/- counts, red/green/hunk styling).
  ACCEPT/REJECT SEMANTICS (honest): per-hunk staging was NOT shipped —
  `git apply --cached` hunk extraction is fragile against the synthetic
  untracked-file diffs main generates, so the panel ships the safe
  per-file path through the existing `workspace:git-action` IPC:
  Stage = accept the whole file into the git index, Unstage = remove
  it from the index (working tree untouched), Discard = drop working-
  tree changes (confirm-guarded; main refuses untracked files). The
  UI copy states this plainly. Remaining: per-hunk accept/reject,
  split diff view, commit box. Verified: typecheck:react OK, unit
  tests pass, build:react OK (counts in the phase summary).

- Phase 3 item 4 — terminal (2026-11-30): xterm.js panel (Terminal
  section) backed by a new main-process PtyService (`pty:create/write/
  resize/kill` IPC + `pty:data`/`pty:exit` events, workspace cwd,
  shell from $SHELL). node-pty 1.1.0 WORKS here — verified by spawning
  zsh under Electron's own Node (ELECTRON_RUN_AS_NODE) and reading back
  its output — after fixing the one real blocker: pnpm installs the
  prebuilt `spawn-helper` without its exec bit, so spawns failed with
  "posix_spawnp failed"; `scripts/fix-node-pty.mjs` (postinstall)
  restores +x durably. If node-pty ever fails to load/spawn, the
  service falls back to a child_process pipe shell and the panel header
  says so honestly ("pipe-shell fallback (no PTY)"). v1 is a single
  session. Remaining: multiple terminal tabs, terminal in the shell's
  bottom panel area (it is a full section today), node-pty asarUnpack
  packaging check in Phase 5. Verified: typecheck + typecheck:react
  OK, unit tests pass, build:react OK (counts in the phase summary).

- Phase 3 item 5 — fs watcher (2026-11-30): new main-side
  `WorkspaceWatcher` (main/workspace-watcher.ts + tests): one recursive
  fs.watch on the open workspace, raw events coalesced through a
  250 ms debounce (pure `createDebouncer`, unit-tested, plus a real
  temp-dir watch test), emitting `workspace:changed` via IPC
  (`workspace:watch`/`workspace:unwatch` in preload). The React
  Workspace panel (tree + git decorations) and Review panel subscribe
  and refresh on it, so agent edits invalidate live without a manual
  refresh. A missing/unwatchable root disables watching silently;
  manual refresh buttons remain. Also in this commit: PtyService's
  constructor rewritten without TS parameter properties (the
  strip-types unit runner rejects them — same fix applied to the
  watcher after its first test run caught it). Verified: typecheck +
  typecheck:react OK, unit 278/278, build:react OK.

- Phase 3 SUMMARY (2026-11-30, branch modernization/phase3-ide,
  stacked on modernization/phase2-agents — NOT merged; PRs #8/#9 are
  another agent's to merge): IDE trio shipped — file tree, CodeMirror
  editor tabs, diff Review, xterm/node-pty terminal, fs-watcher
  invalidation. Remaining Phase 3 work, honestly: per-hunk
  accept/reject in Review, split diff view + commit box, multiple
  terminal tabs + terminal as a bottom panel (it is a full section
  today), file-tree context-menu CRUD + rename, editor find/replace
  UI (CodeMirror's built-in search panel ships with basicSetup but
  was not separately verified), node-pty asarUnpack packaging check
  (Phase 5), and the coordinator's GUI/computer-use verification pass
  over every new surface.

## Phase 7 — final research pass (added by Duckets, 2026-11-30 16:07 ET)

Runs ONLY after Phases 0-6 are finished and verified. Online research for:
(1) features that could be added, (2) enhancements to what was built,
(3) anything else that needs doing — gaps, upstream Grok Build moves since
2026-11-30, competitor AI-IDE developments, grok-local CLI changes.
Deliverable: a written research report with sources, recommendations ranked
by impact vs effort, and a proposed next-phase backlog. RESEARCH AND
RECOMMENDATIONS ONLY — do not build Phase 7 items without Duckets' go.
Status: QUEUED (Phases 2-remainder merged, 3-6 still ahead of it).

- Phase 4 item 1 — SystemOne/D1 panel + theme segmented control (2026-11-30, branch modernization/phase4-parity, stacked on phase3-ide): Runtime section is now a real panel fed only by the existing systemone:status IPC — shim health + URL, D1 pair (d1-2b / d1-omni-2b), model_selection + thinking pins shown READ-ONLY with honest copy (pins change in ~/.grok-local/config.toml [systemone]; no write path was added because main has no safe config-pin writer and model_selection must stay pinned by default — auto stays advisory, never loads/unloads), and last-route evidence from systemone-last-route.json rendered field-by-field (tier, routed effort, thinking applied/mode, advisory vs selected model, confidence, uncertain flag, ranking, /decide tie-break + second-opinion when the payload carries them — absent fields render as absent, never invented). Also fixes the Phase 1/2 vision note: Settings theme picker is now a one-row segmented control (system/light/dark, aria-pressed) instead of three full-width bars. Verified: typecheck + typecheck:react OK, unit 278/278, build:react OK.

- Phase 4 item 2 — Extensions hub (2026-11-30): the Skills section is now a tabbed Extensions hub (Skills / MCP servers / Hooks / Plugins / Personas & agents / Workflows). New read-only main module parity-panels.ts (+5 tests): parsers for grok-local mcp list and plugin list text output, inspect --json hooks extraction with event+target dedupe, bundled listings from ~/.grok-local/bundled, agentflow plan listing, grok-local memory metadata. New parity:extensions IPC execs the three list commands directly against the resolved grok-local binary (NOT via backend.runTool, which refuses while a run is active — listings stay live during runs; 20s timeout, per-source error fields, nothing mutates). All tabs are read-only by design: the CLI surfaces are list-only, so enable/disable/install stay in the TUI/CLI and the copy says so — no fake toggles. Personas/agents are the real bundled listings; workflows combine the existing backend:workflows IPC with bundled workflows. Verified: typecheck + typecheck:react OK, unit 283/283, build:react OK.

- Phase 4 item 3 — Memory + Plans panels (2026-11-30): two new rail sections. Memory panel keeps the two stores honestly separate: (a) grok-local memory — parity:grok-memory IPC lists ~/.grok-local/memory file metadata + MEMORY.md section headings ONLY (bodies never read; unit test asserts body text cannot leak into the summary) plus the memory-v2 entry count; memory clear stays a CLI-confirmed action, deliberately not offered. (b) Desktop DuckBot long-term memory — existing memory:health IPC (enabled/available, embedding provider/model, chunk/entity stats). The DuckBot status was used for the enabled? signal because grok-local inspect carries no memory-enabled flag. Plans panel: parity:plans IPC lists ~/.grok-local/agentflow/plans/<id>/PLAN.md as title (first heading) + mtime, read-only, newest first, capped at 60; per-session plan.md stays in the Agents context inspector via the existing session-plan IPC (needs cwd+session) — no fake merged view. Verified: typecheck + typecheck:react OK, unit 283/283, build:react OK.

- Phase 4 item 4 — Runs drawer + Schedules toggle (2026-11-30): Runs rows are now selectable; the detail drawer renders the full runs-store record (full prompt, model, started/finished, duration from latencyMs, tokens in/out, cost when the CLI reported it, workspace, grok session + thread ids, MoA advisor counts, classified error, and the recovered event tail when present) — fields the record does not carry render as absent, never estimated. Schedules: the schedules IPC already supported toggle (schedules:toggle existed in main + preload), so each task gets a real Enable/Disable button wired to it, the list reloads on toggle and on schedules:event pushes, and last status/running state are shown. There is still no schedule EDIT IPC (add/remove/run-now exist; no update), so no editor was faked — documented in the panel copy. Verified: typecheck + typecheck:react OK, unit 283/283, build:react OK.

- Phase 4 item 5 — Browser section, honest surface (2026-11-30): ACTUAL STATE RECORDED — the full Browser Agent (live page view, click/type, screenshots) lives in the Solid renderer (src/renderer/views/BrowserAgentTab.tsx, browser-agent-protocol) and was NOT rebuilt in React; the task's honesty rule applied. The React Browser section is now an Astryx-styled status surface fed by the existing browser IPC: browserAgent.status (running/url/title) + host-controls browser status, plus plain copy stating the interactive agent lives in the classic (default) UI and the React shell is opt-in via GROK_DESKTOP_UI=react. No protocol changes, no fake controls. Verified: typecheck + typecheck:react OK, unit 283/283, build:react OK.

- Phase 4 item 6 — Telegram split (2026-11-30): the React Agent section is no longer a placeholder. It splits the old combined Agent surface into three cards, all from existing IPC: Remote Agent (telegram:status — connected, token-saved boolean only, polling, bot @username, last poll, last error, webhook/command-menu state; the token value is never exposed to the renderer), Automation (the option fields the same payload carries — allowed/pending chat counts, auto-approve-first, require-mention, reactions, notifications mode, status indicator, cool-off, home-chat-set boolean), and Memory (memory:status — enabled/available/embeddings; full detail in the Memory section). The panel subscribes to telegram:changed and refreshes live. Honest limits in copy: connect/token entry and chat approvals stay in the classic UI — this split is a status surface, not a duplicated settings surface. Verified: typecheck + typecheck:react OK, unit 283/283, build:react OK.

- Phase 4 item 7 — Settings migration (2026-11-30): the React Settings shell now carries, beyond Appearance (segmented theme control) and Health: a grok-local CLI section (resolved binary path + version + availability, fork update-check status — display only; the override stays an env/classic action, and the copy names grok-local update --check, never the xAI installer), a Providers & endpoints section (providerSecrets.list — label, baseUrl, modelId, key-saved boolean; the IPC never returns secret values and no new secret handling was added — key entry stays classic), LM Studio endpoint/loaded counts, and the desktop app version. Everything without a safe React path is listed in-panel under Still in the classic view (Telegram connect/token + approvals, provider key entry, run defaults incl. allow/deny/tool lists, MoA presets, schedule creation, memory paths/embedding choice, host-control scripts) — one home per setting, no duplication. Verified: typecheck + typecheck:react OK, unit 283/283, build:react OK.

- Phase 4 SUMMARY (2026-11-30, branch modernization/phase4-parity, stacked on modernization/phase3-ide — NOT merged; merges are another agent's): all 7 items shipped as per-item commits. Remaining Phase 4 work, honestly: SystemOne pin WRITE path (needs a safe main-side config writer that preserves the pinned default — deliberately not built), schedule EDIT form (no update IPC), MCP/plugin enable/disable (CLI list surfaces are read-only), React Browser Agent rebuild (out of scope by the honesty rule — Solid surface remains the real one), Telegram write controls in React (token entry intentionally stays classic), per-hunk review items carried from Phase 3, and the coordinator's GUI/computer-use verification pass over every new panel (builds/tests here; no computer use in this thread per instructions).

- Phase 5 (coordinator-run after the dispatched agent stopped on an
  execution-risk flag before starting; coordinator's own repo access was
  clean): DONE items — (1) Code-splitting: Workspace/Review/Terminal panels
  are React.lazy chunks (Terminal 416 KB = xterm, Workspace 1.31 MB =
  CodeMirror + markdown language-data, Review 7 KB); initial main chunk
  1.56 MB instead of ~3.3 MB unsplit. (2) Packaging config: asarUnpack for
  node-pty added to electron-builder.config.ts. (3) Auto-update VERIFIED
  wired: main/desktop-updater.ts + IPC registered in main/index.ts, publish
  provider = github Franzferdinan51/Grok-Build-Desktop-App (the fork's own
  releases, never x.ai); React Settings shows the fork update check.
  (4) A11y: rail already carried aria-labels/aria-current + nav landmark;
  added :focus-visible ring. (5) Narrow-window: 1100px agents-grid step
  added (900/760 steps existed). (6) Docs: README install no longer curls
  x.ai (grok-local prereq + GROK_DESKTOP_UI note + unsigned-open steps),
  sign-in step rewritten local-first, config home ~/.grok-local;
  ARCHITECTURE backend paragraph rewritten (grok-local/ACP/:8766/D1 pair);
  PROVIDERS config-home refs fixed. (7) PARITY GATE for flipping
  GROK_DESKTOP_UI=react to default — still missing in React: Browser Agent
  (full UI is Solid-only), Telegram write controls, MoA/provider secret
  editing, schedule edit form, per-hunk diff review, multi-tab terminal,
  SystemOne pin write path, shiki/KaTeX/Mermaid. Default stays Solid until
  that list clears or Duckets orders the flip.
- Phase 5 packaging VERIFIED 2026-11-30: first package:mac run failed at
  codesign (local run auto-discovered the Apple Development identity;
  codesigning over SSH hits the keychain ACL wall — known fleet issue).
  Re-run with CSC_IDENTITY_AUTO_DISCOVERY=false + GROK_DESKTOP_REQUIRE_SIGNING=0
  SUCCEEDED: dist/Grok Build Desktop-0.2.37-mac.dmg + .zip + latest-mac.yml.
  app.asar.unpacked contains node-pty pty.node + spawn-helper (rwxr-xr-x) —
  the packaged terminal can spawn. Local package builds must always use the
  unsigned env; signing stays a CI-with-secrets concern.

- Phase 6 — tailnet WebUI gateway + PWA: DONE (2026-11-30, branch
  modernization/phase6-gateway, stacked on phase5-polish — NOT merged).
  ARCHITECTURE CHOICE: a standalone Node package `packages/gateway`
  (no Electron) instead of a desktop-main mode — the main process is
  Electron-bound (IPC/safeStorage/node-pty), so the gateway talks to
  the same backends directly: grok-local ACP over stdio (same handshake
  as main/grok-acp.ts; permission requests brokered to the client,
  60 s no-answer = cancelled, fail-closed), plus read-only probes —
  `grok-local version --json` / `models` / `sessions list`, SystemOne
  shim :8766 /healthz + config pins + last-route file, LM Studio
  :1234 /api/v0/models (the ONLY LM Studio call; nothing loads/unloads).
  TRANSPORT: hand-rolled RFC 6455 WebSocket server (no new dependency —
  offline-first), token auth as first frame (token generated on first
  run at ~/.grok-local/gateway-token, 0600, printed once at startup,
  constant-time compare, never in a URL/log; 5 failures/min/address =
  1 min lockout). Wire events are the packages/types AppEvent union,
  imported not forked (gateway/src/protocol.ts maps ACP session/update
  to it). BIND: Tailscale IP 100.68.208.113 only (loopback fallback);
  any other bind refuses to start without --i-know (verified). PORT:
  8932, not the planned 8931 — 8931 is already held on this Mac by
  Duckets' tinyplanet static server (left untouched).
  PWA: gateway serves out/renderer-react statically, injects manifest
  link + SW registration into index.html, serves manifest + sw.js
  (offline shell only; live data always via WS; no external assets).
  RENDERER SHIM: renderer-react/gateway-api.ts installs a WS-backed
  window.api when no Electron preload exists — subset: backend
  status/models/run/cancel/onEvent/onPermissionRequest/
  respondPermission, systemone.status, localStudio.status,
  conversations.summaries/list/save (save is browser-local echo; the
  gateway keeps no thread store), projects.list (Mac home),
  store (localStorage), app.getVersion. Everything else rejects with
  "Not available in the tailnet WebUI" — full window.api parity is
  explicitly NOT claimed (workspace/terminal/telegram/MoA/browser-agent
  etc. stay desktop-only). AppEvent -> legacy BackendEvent translation
  is pure + unit-tested.
  GITHUB WEBHOOK: SKIPPED, documented in packages/gateway/README.md —
  it needs a public ingress; this box is tailnet-only by design and no
  tunnel dependency was added.
  VERIFIED LIVE on the Mac: gateway tsc clean + 12/12 gateway unit
  tests (auth, protocol mapping/parsers, WS frames); desktop typecheck
  + typecheck:react OK, unit 287/287, build:react OK. lsof: single
  listener 100.68.208.113:8932 (node). curl: index 200 with manifest
  injected, manifest + sw.js 200, /healthz ok. WS client: bad token ->
  AUTH_REJECTED + server close; good token -> AUTH_OK, status
  (grok-local 0.7.0 / base 1.0.45), models (32, default + 24 LM Studio
  details), systemone (healthy, pinned, auto, d1-2b/d1-omni-2b),
  sessions (20 — incl. the round-trip session itself), and one ACP run
  against lfm3-1.7b (small model, per plan) streamed typed events and
  completed with the exact reply "GATEWAY_OK" + a real session id.
  One fix folded in: `grok-local sessions list` is cwd-scoped, so the
  gateway runs it from the home dir for the global store. The gateway
  was STOPPED after verification (off by default; start with
  `pnpm gateway` from the repo root). LEFT: phone-side visual check of
  the PWA (coordinator/Duckets), desktop toggle to spawn the gateway
  (v1 is the script only, per plan), full window.api parity (not a
  goal), webhook triggers (skipped, above).

### Closing verification session (coordinator, computer use + vision, 2026-11-30)
Launched the Phase-6-tip React build and drove it: Agents (empty state now centred; msg counts on their own line; model picker shows the default model as loaded with its context size; status bar reports LM Studio loaded counts), Runs (clean titles), Workspace (clean layout; found: stale QwenTest project folder no longer exists -> raw ENOENT toast; fixed in dd9d130: tree returns empty + honest empty copy), Terminal (real node-pty zsh; typed echo executed, output rendered), Runtime/D1 (shim healthy, d1-2b/d1-omni-2b, pins pinned/auto read-only, live last-decision evidence from the same afternoon). Inspector mid-word wrapping persisted after the first CSS fix (Astryx element is not span/p; layered !important weakest) — broadened + unlayered in dd9d130; visual re-check of that one item is deferred to the next GUI session by the no-re-grab rule. Computer session ended explicitly; no computer calls after.

## Program close-out (2026-11-30, final merge run)

- PR #15 (Phase 5, replacement for auto-closed #12) MERGED — merge commit
  a7ff7ca. CI: Windows PASS; macOS failed twice on the WorkspaceWatcher
  burst test (0 emits), root-caused in this run: the test wrote its burst
  immediately after watch() returned, and on loaded GitHub macOS runners
  the FSEvents stream is not yet live, so the writes were lost before the
  poll window mattered. Fixed test-only in 0652b6f (probe writes until the
  watcher proves live, drain to a quiet window, then measure the burst;
  production watcher unchanged) — the macOS job then passed in 1m38s.
- PR #16 (Phase 6, replacement for auto-closed #13) MERGED — merge commit
  bf1d519. CI macOS + Windows PASS. Main is now the complete Phases 0–6
  tree; no modernization PRs remain open.
- Deferred visual check COMPLETED (one GUI session from merged main
  bf1d519, React UI; session ended explicitly, no computer calls after):
  the context-inspector wrapping fix (dd9d130) is VERIFIED — the unlayered
  `.agents-inspector * { overflow-wrap: break-word !important; word-break:
  normal !important; }` rule is in effect; the workspace path
  (/Users/duckets/Library/Application Support/@grok-build/desktop/Scratch)
  and the model id tess-4.5-26b-a3b-prime-splash wrap inside the ~180px
  inspector column with no overflow or clipping (a spaceless path segment
  wider than the column splits mid-token — break-word working as
  designed). Also verified in the same session: Agents transcript + error
  cards, Terminal (real node-pty — a typed echo executed and its output
  rendered), Runtime/D1 panel (shim healthy on 127.0.0.1:8766, pair
  d1-2b / d1-omni-2b, pins pinned/auto read-only, live last-decision
  evidence from 2026-11-30 16:36:56), and the status bar (grok-local
  0.7.0, SystemOne pinned / thinking auto, LM Studio loaded count).
- FINDING (pre-existing, not a modernization regression):
  scripts/package-local.mjs (`pnpm install:mac`) bundles main with esbuild
  format=esm, and that bundle throws `ReferenceError: __dirname is not
  defined` (appIconPath) at startup — an .app installed by that script
  starts but never creates a window. The electron-builder packaging path
  (the Phase 5 dmg) uses the electron-vite builds and is unaffected; the
  GUI verification above ran the electron-vite build from this checkout.
  Fix candidate: emit the package-local esbuild main bundle as CJS, or
  add an ESM __dirname shim in package-local.mjs.
- Phase 7 research: full report at docs/PHASE7-RESEARCH.md. Top
  recommendations: (1) ACP v2 readiness in the client, (2) shiki/KaTeX/
  Mermaid in the React transcript, (3) worktree-isolated parallel runs +
  multi-transcript concurrent UI, (4) schedule edit form
  (schedules:update IPC), (5) SystemOne pin write path. Proposed backlog:
  Phase 8 rendering & runs, Phase 9 parity closure, Phase 10 protocol
  watch.
- React default flip judgment (under Duckets' 2026-11-30 discretion
  grant): DO NOT FLIP YET. The Browser Agent's full UI and Telegram write
  controls are still classic-only, and both are first-class surfaces;
  flipping now would silently demote them. Flip after Phase 9 parity
  closure, or ship React-default together with an in-app deep link that
  opens the classic UI on those two surfaces.
- Phase 9 parity item 5 — SystemOne pin write path (2026-11-30): the
  Runtime/D1 panel's Pins card is no longer read-only. New main-process
  writer (src/main/systemone-config.ts) persists thinking /
  model_selection in ~/.grok-local/config.toml [systemone] via IPC
  systemone:set-pins + preload window.api.systemone.setPins. Vocabularies
  are grok-local's own (thinking: off|low|medium|high|xhigh|ultra|auto;
  model_selection: pinned|auto — defaults unchanged: auto / pinned).
  The writer is surgical (only the two value tokens change; comments,
  other sections, key order and formatting are byte-preserved), inserts a
  missing key/section, writes atomically (temp + rename) and re-reads to
  confirm. Effect timing: grok-local reads [systemone] via
  SystemOneConfig::load() at run/session start, so changes take effect on
  the next grok-local run/session — the shim never reads these pins and
  nothing here calls it, restarts anything, or loads/unloads a model;
  setting model_selection=auto is a config write only. The tailnet WebUI
  gateway stays read-only (its setPins rejects as desktop-only). 13 new
  unit tests cover round-trip byte preservation, insertion, missing
  section, invalid-value rejection and idempotence; a live round-trip
  (auto → high → auto) restored the real config byte-identically.

- Phase 9/10 parity item 8 — per-hunk accept/reject in the React Review
  panel (2026-11-30): SHIPPED for tracked files with a working-tree
  diff. Pure `shared/hunk-patch.ts` splits a diff into file header +
  whole hunks and builds a standalone patch from selected hunk indexes
  (hunks copied verbatim, so @@ counts stay as git computed them; no
  hunk splitting). New `workspace:git-hunk-action` IPC: main rebuilds
  the patch from a FRESH `git diff` (renderer names file + hunk index +
  action only), then feeds it via stdin to argv-spawned `git apply
  --cached` (Stage hunk) or `git apply --reverse` (Discard hunk,
  confirm-guarded in the panel). One hunk per call; the panel refreshes
  between calls. Deliberately NOT shipped: unstage-hunk (the panel diff
  describes unstaged changes only), per-line selection, and any hunk
  path for untracked files (file-level only, stated in the UI). Tests:
  unit tests for patch construction (single-hunk extraction, header
  preservation, "\ No newline" markers, bad-index rejection) plus a
  real-temp-repo integration test (stage hunk 1 of 2 → index holds
  region 1 only, working diff keeps region 2; discard the rest → disk
  = HEAD + region 1). test:unit 314/314, typecheck + typecheck:react
  OK. GUI verification on a scratch repo is the coordinator's pass.


## Phase 8/9 close-out — the flip (2026-11-30)

All Phase 8/9 items shipped and merged (PRs #18-#27): package-local ESM
__dirname shim + React renderer in install:mac builds (#18); ACP v2
client tolerance + probe surface, with docs/ACP-V2-READINESS.md proving
grok-local 0.7.0 is ACP v1-only (#19); schedules:update IPC + edit forms
in both shells (#20); shiki/KaTeX/Mermaid transcript rendering, fully
lazy-loaded (#21); Browser Agent full React UI (#22); Telegram write
controls in React (#23); multi-tab terminal (#24); per-hunk stage/discard
in Review (#25); provider secret + MoA editing in React Settings (#26);
SystemOne pin write path (#27).

FLIP JUDGMENT: with Browser Agent and Telegram — the two first-class
surfaces that blocked the flip — at verified build/test parity, and every
other Phase 5 gate item closed (rendering, schedule edit, pin write,
terminal tabs, per-hunk, MoA/secrets), the default UI is now React.
window-factory loadRenderer loads out/renderer-react by default; the
classic Solid renderer remains one env var away
(GROK_DESKTOP_UI=classic or =solid) and is still built and shipped. The
Quick Entry window remains classic-only by design (no React equivalent
exists; it is a small standalone surface, not part of the parity gate).
GUI verification of the flipped installed build is recorded in the run
handoff that accompanies this entry; anything found wanting there is a
follow-up issue, not a silent claim.


## Phase 8/9 final close-out — install saga end + verification record (2026-11-30)

The Phase 8/9 close-out entry above said GUI verification of the flipped
installed build "is recorded in the run handoff". This entry is that
record, and it supersedes any implication that the verification had
passed at the time: it had not. Getting the locally installed app to
launch at all took three more fixes after #28, because the
`package-local` (`install:mac`) path had three stacked defects:

1. **Missing runtime dependencies (#29, `ea9c3e2`).** The assembled .app
   shipped only `out/` + `package.json`, but esbuild kept every npm dep
   external, so `electron-log` / `electron-updater` /
   `electron-window-state` imports failed MODULE_NOT_FOUND at startup
   and Electron parked in a modal "JavaScript error in the main process"
   NSAlert before any window existed. Diagnosed live (process sampled
   stuck in `-[NSAlert runModal]`, no window, no log lines). Fix: bundle
   the pure-JS deps into main; copy playwright / playwright-core /
   node-pty dereferenced into the app.

2. **Transitive dependency resolution (#30, merge `a5334c8`).** The
   first install run with the #29 script failed: `require.resolve`
   cannot find `playwright-core` from the desktop package root because
   it is a *transitive* dep of `playwright` and pnpm isolates it in the
   `.pnpm` store (reproduced in isolation; resolving through
   playwright's own directory succeeds — it was NOT an exports-map
   issue). New `scripts/resolve-runtime-dep.mjs` resolves directly,
   else through an anchor package, else via entry-point + walk-up;
   `test:scripts` covers it (3/3). Also gitignores `dist-install/` (a
   built .app was nearly committed by a stray `git add -A`).
   Riding along in #30 (`639120e`): the `WorkspaceWatcher emits once
   for a burst of file writes` test failed twice in CI with
   `2 !== 1` while passing locally. Root cause: the test's 30 ms
   debounce is shorter than FSEvents delivery jitter on loaded GitHub
   macOS runners, so one synchronous burst arrived as two raw events
   >30 ms apart and fired the debouncer twice (the earlier liveness
   fix, `0652b6f`, addressed the opposite failure — 0 emits). Test now
   uses a 300 ms debounce (production uses 250 ms), pauses longer than
   the debounce between probe writes (continuous probing starved the
   debounced emit and hung the test locally), flushes in-flight emits
   before measuring, and always closes the watcher via try/finally.
   Local: watcher file 5/5, full suite 369/369; CI green after.

3. **Escaping framework symlinks (#31, merge `d12722c`).** With #30 in,
   the installed app started, created its window, and died ~1 s later:
   every Electron Helper (GPU, network, renderer) crashed with
   EXC_BREAKPOINT in
   `electron::fuses::IsLoadBrowserProcessSpecificV8SnapshotEnabled()`.
   Root cause: Node `cpSync` canonicalizes symlink targets to absolute
   paths unless `verbatimSymlinks` is set, and because
   `node_modules/electron` is itself a pnpm symlink, the assembled .app
   shipped its framework symlinks (`Versions/Current`, the framework
   binary, `Resources`) pointing OUT of the bundle into the checkout's
   `.pnpm` store — the framework loaded from a different bundle than
   the main executable (proven by `readlink` on the installed app, and
   by bisection: pristine, renamed, and renamed+app-content copies
   assembled with `cp -R` all ran fine; only the cpSync bundle
   crashed). Fix: `verbatimSymlinks: true` on all three bundle copies,
   plus `assertNoEscapingSymlinks()`, which walks the assembled bundle
   and fails the install loudly if any symlink resolves outside it.

**Install proof (2026-11-30, after #31):** `install:mac` completes
with the guard green; the installed app's framework symlinks are
relative again (`Versions/Current` -> `A`); launching
`/Applications/Grok Build Desktop.app` reaches "Window ready" in the
app log with main + GPU + network + renderer processes alive and zero
new Helper crash reports. Remaining launch noise, both pre-existing
and non-fatal: the updater logs ENOENT for `app-update.yml` on this
unsigned local path, and startup logs "Interrupted run recovery
failed: TypeError: Cannot read properties of undefined (reading
'map')" — flagged here as a follow-up observation, not introduced by
these fixes.

**GUI verification — PARTIAL, stated plainly.** A computer-use session
(cc-5) was opened against the installed app. Its first observation
showed the React-default Agents view rendering (activity rail,
sessions list, context inspector with the workspace path and model id
wrapping inside the column — the `dd9d130` fix — composer with model
picker). At that point the session's observation result was flagged
by the system safety check, and per protocol the session was ended
immediately; no further computer calls were made. The per-item
checklist was therefore NOT completed: schedule edit form save
round-trip, Browser Agent UI, Telegram panel, terminal multi-tab,
per-hunk stage/discard on the prepared scratch repo, SystemOne pin
toggle round-trip, and Settings dummy-secret round-trip remain
GUI-unverified (all are covered by unit/integration tests and were
build-verified, but that is not GUI verification). Nothing was
toggled, created, or sent during the partial session, so there was
nothing to restore. Separately: KaTeX/Mermaid transcript rendering
could not have been verified from history anyway — no stored
conversation contains math or mermaid content, and no chat model is
currently loaded in LM Studio (embeddings only), so producing such
content would require loading a model, which stays Duckets' call.
Shiki highlighting does have code-bearing conversations in history
and can be checked in the same future session.

**State at close:** all Phase 8/9 work and all three install fixes are
merged to main (tip `d12722c` before this entry). The installed app on
the Mac is the fixed build and launches. Outstanding follow-ups:
(1) the interrupted-run-recovery TypeError at startup; (2) the
GUI-verification checklist above, to be run in a fresh session;
(3) the gateway's duplicate ACP client still lacks the #19 tolerance
changes (already noted in docs/ACP-V2-READINESS.md).

---

## Addendum — hamburger toggle, the electron-store shim, and the completed GUI pass (2026-11-30, later)

**PR #33 (merge `420ef23`, feat `b412d2b`) — visible hamburger sidebar toggle.**
Duckets reported there was no way to collapse the sidebar into a hamburger
menu: Phase 1 shipped Cmd+B only. The React shell now has a Lucide `Menu`
button at the top of the always-visible rail (aria-expanded, tooltip naming
the Cmd+B shortcut, which still works), driven by a pure `sidebar-state.ts`
reducer (toggle / narrow / wide, remembering a manual collapse across
resizes; 5 unit tests). At window widths of 760px or less the sidebar
becomes a fixed drawer instead of `display:none`. CI green on macOS and
Windows; local typecheck (both configs) clean, unit tests 374/374.

**PRs #34 + #35 (merges `c03e7bf` / `759be53`, fixes `8cd2c0b` / `34956b1`) —
the packaged app's store was a no-op.** Found while trying to run the GUI
checklist: the installed app showed "No projects" and "No scheduled tasks"
while the on-disk store held 5 projects, 100 runs and real telegram state
(valid JSON, parses in Node). The installed main bundle contained
`src/shims/electron-store.ts` — a type-only stand-in class (`get` returns
the default, `set`/`delete` do nothing) that tsconfig `paths` maps
`electron-store` to so `tsc` skips the conf/type-fest type graph. Both
build paths honored the mapping at runtime: rollup in the electron-vite
configs, and esbuild in `scripts/package-local.mjs` — which is the path
`install:mac` actually uses, so fixing vite alone (#34) changed nothing
in the installed app; the esbuild alias in package-local (#35) is what
cured it. Fixes: `electron-store` in `rollupOptions.external` in both
vite configs; `alias` to the real package entry in package-local's
esbuild call (bundled, per its pure-JS rule — the package is not copied
into the .app). Symptoms now gone, all verified in the reinstalled app:
projects/runs/schedules read from disk, writes persist, and
`telegram:chats` no longer throws `Cannot read properties of undefined
(reading 'chatProfiles')`.

**GUI verification — completed (session cc-6, reinstalled fixed build).**
Every item screenshot-inspected; the session was ended explicitly when
the GUI work finished.

- Hamburger toggle: PASS. Expanded and collapsed states both clean —
  labeled sidebar hides, content reflows with no overlap or clipping,
  status bar intact, aria-expanded flips, re-expand restores.
- Context-inspector wrapping (`dd9d130`): PASS (from the cc-5 partial
  pass; re-confirmed by the populated inspector in cc-6).
- Schedule edit form save round-trip: PASS. A seeded disabled schedule
  rendered in the panel; Edit opened the form fully prefilled; renaming
  and saving persisted to the store file with the same id
  (`schedules:update`, in place). Seed removed afterward by restoring
  the pre-seed store backup byte-identical (md5 verified).
- Browser Agent UI: PASS. Session card, agent chat, tab strip, nav +
  address bar, quick actions and prompt box all render; host-control
  shows an honest "helper not configured" state. Minor cosmetic:
  the chat card header crowds the model chip ("tools" wraps).
- Telegram panel: PASS (post-fix). Real state renders — token on disk,
  polling paused, authorized chats (@DucketsMcquackin and a group) with
  Copy id / Revoke, channel toggles, diagnostics. No sends; Reconnect
  not pressed.
- Terminal multi-tab: PASS. Live node-pty session in the project cwd;
  created Terminal 2, switched back to Terminal 1, `pwd` executed and
  printed the project path.
- Per-hunk stage/discard: PASS. On a seeded two-hunk change in a
  scratch repo, "Stage hunk" staged exactly hunk 1 (git-verified:
  `git diff --cached` held only region A; region B stayed unstaged).
  Scratch repo restored to both-hunks-unstaged afterward.
- SystemOne pin toggle round-trip: PASS. thinking auto -> low verified
  in `~/.grok-local/config.toml`, then back to auto; file md5 returned
  to its exact pre-check value. `model_selection` stayed `pinned`.
- Settings: renders PASS (appearance, grok-local CLI card, providers,
  MoA form, health checks all green). The dummy-secret save round-trip
  could NOT be executed: the computer-use layer refuses to type into
  password fields by design (not an app defect); the provider-secrets
  IPC remains covered by its unit tests. Cosmetic bug noted: the
  "Still in the classic view" note renders two literal `\u2014` escape
  sequences instead of em-dashes.
- Transcript rendering: PARTIAL, unchanged from the cc-5 note.
  Markdown structure (headings, bold, inline-code chips, aligned
  tables, tool chips, collapsed Thinking, phase lines) verified
  visually in stored conversations. Shiki fenced-block highlighting
  was NOT visually verified — no fenced code block exists in the
  viewable history of the checked conversations. KaTeX/Mermaid remain
  not verifiable without a chat model loaded in LM Studio (embeddings
  only; loading one is Duckets' call).

**New follow-up — no project switcher in the React shell.** The sidebar
project rows are display-only (`side-item-static`, no click handler),
and Workspace/Terminal/Review bind to `projects[0]`
(`WorkspacePanel.tsx` takes the first list entry). Reaching the scratch
repo for the checks above required reordering the store. The classic
shell can switch projects; the React shell needs a picker. Also still
open: the interrupted-run-recovery TypeError at startup, the updater
`app-update.yml` ENOENT on the unsigned local path, and the gateway ACP
client tolerance parity (#19). One data note: several stored project
paths (e.g. `~/Desktop/QwenTest`) no longer exist on disk — the app
surfaces an honest ENOENT with a dismiss action.

**Final state:** main tip `759be53` (this entry's branch merges it in).
The installed app is built from that main, launches to a ready window,
and runs on Duckets' original store (restored byte-identical after the
seeded checks). Nothing is left toggled, seeded, or sent.

---

## Addendum — follow-up list: project switcher, startup noise, cosmetics, gateway ACP parity (2026-11-30, later still)

All four code items shipped as their own PRs, CI green on macOS and
Windows, merged to main (tip `f0ebc7b` after this batch):

**PR #36 (merge `a8bb740`) — real project switcher in the React shell.**
The sidebar project rows were display-only and Workspace / Terminal /
Review / Agents all bound to `projects[0]`. Now: `ProjectSnapshot`
gains `exists` (main inspection + preload type parity); a pure
`project-select.ts` (pick / workspace-binding / initial-resolution
helpers, 3 tests) drives a selection held in the shell store and
persisted as `ui.activeProjectId` plus the classic `workspace.last`
path key, so both shells agree. Sidebar rows are clickable with an
active highlight; `useWorkspaceRoot`, AgentsWindow, BrowserPanel and
the StatusBar all bind to the active project. A stored project whose
folder no longer exists is shown with a **Missing** badge and a
remove affordance; clicking it explains instead of surfacing a raw
ENOENT, and a missing active project never binds panels (they fall
back to the first existing project). Empty list renders an explicit
"No projects yet" state. Unit suite 377.

**PR #37 (merge `c590bbd`) — startup noise.**
(1) The interrupted-run-recovery TypeError ("Cannot read properties
of undefined (reading 'map')") root cause: `reconcileInterruptedRuns`
mapped over the raw store `runs` slice, which can be absent or
non-array in older/partial configs. Guarded at the crash site and in
`listGrokRuns` via the existing `storeArray` helper, with regression
tests for undefined/null/non-array input. (2) The updater
`app-update.yml` ENOENT: builds assembled without electron-builder
(the unsigned local `install:mac` path) have no update feed file at
all. `DesktopUpdater` now detects the missing feed up front (an
injectable `feedFileExists` keeps it testable) and parks in an honest
unsupported state — "Updates are not configured in this build" —
with a single info log; manual checks return that state. Real
release builds with `app-update.yml` are untouched. Verified after
reinstall (see below): the fresh startup log contains no recovery
failure and exactly one updater info line per launch, and both
launches reached "Window ready".

**PR #38 (merge `7035cc1`) — cosmetics.** The Settings "Still in the
classic view" note rendered literal `\u2014` sequences: escapes are
not interpreted in JSX text, only inside JS strings. Three JSX-text
spots in `panels.tsx` now use the real em-dash character (the
remaining occurrences are inside quoted strings and render
correctly). The Browser Agent chat header could not shrink its title
block, squeezing the supporting line against the model select; the
header now wraps, the text block flexes with `min-width: 0`, and the
select flexes within its cap.

**PR #39 (merge `f0ebc7b`) — gateway ACP tolerance parity.** The
gateway's duplicate ACP client (`packages/gateway/src/acp.ts`) never
received the desktop #19 work. It now mirrors it: probe surface
(`AcpProbe`, `acpProbeFromInitialize`, `onProbe`), prompt `messageId`
(result carries `probe` + `messageId`), background-work extraction
(`onBackgroundWork`), `replay_complete` handling (`onReplayComplete`,
not forwarded as a regular update), and `isPausedToolUpdate`. Paused
status also survives the event mapping: `ToolStatus` gains `paused`
and the gateway `toolStatus` passes it through instead of mangling it
to `in_progress`. New `acp.test.ts` (helper tests + a fixture stdio
run mirroring the desktop v2 test); gateway suite 15/15.

**GUI verification — PARTIAL again, stated plainly.** The app was
reinstalled from merged main via `install:mac` and relaunched
alongside a throwaway `--user-data-dir` instance seeded with two
existing projects, one missing project, and a synthetic conversation
containing a fenced code block, a KaTeX expression, and a Mermaid
diagram (the item-5 route works mechanically: the instance launched,
reached "Window ready", and read the seeded profile). In the GUI
session (cc-8), the initial activation observation of the REAL app
showed the new sidebar live: QwenTest, hermes-browser,
Grok-Build-Desktop-App and Custom-Code-Harness each rendered with a
Missing badge and a "Remove missing project" button, and Scratch
rendered normally. The session's next observation result was then
flagged by the system safety check; per protocol the session was
ended immediately and no further computer calls were made. NOT
completed: click-level project switching across panels, the Settings
note and Browser Agent header visual checks, and the synthetic
transcript rendering inspection — items 1 and 3 rest on unit tests,
typechecks, the log evidence above, and the sidebar observation;
item 5 (Shiki/KaTeX/Mermaid visual verification) remains open with
the throwaway-profile route proven and ready for a future session.
The throwaway profile was discarded; the real store is byte-identical
to its pre-run state (md5 `faede61f…`), and the real app was left
running from the merged build.

## Addendum — defect-fix verification: install + GUI pass cc-11 (2026-11-30, night)

The three defect fixes from the cc-9 verification (PRs #41, #42, #45)
were merged but never installed or visually verified — the fix run
was execution-risk stopped at its final `git pull`. This run finished
exactly that tail: cleanup, install, one GUI session, this record.

**Cleanup + install.** The disposable seeded instance from the
root-cause work (pid 92549, `--user-data-dir=/tmp/gbd-seed2`, CDP
9223) was closed and `/tmp/gbd-seed2` deleted. The app was
reinstalled via `install:mac` from main tip **`b7aa6df`** (the tip
when this run started; main later advanced to `7a17cdf` via UX PR
#47 — the installed build is `b7aa6df`). The installed bundle was
verified to contain all three fixes before any GUI work: fix commits
`2e8c40d` (#41), `8b7f1f5` (#42) and `c5e5fc7` (#45) are ancestors of
`b7aa6df`; `foreignObject` is present in the installed rich-render
chunk, "Loading files" in the WorkspacePanel chunk, and the
`max-width:168px` chip rule in the built CSS. The real-app instance
left running from before the install was still the pre-fix build
(started 21:47, install landed 22:34), so it was restarted; the GUI
checks below ran against the new build.

**GUI session cc-11** (ended explicitly with `computer.session`
end; no computer calls after; no observation was safety-flagged this
time). Seeded checks used a throwaway `--user-data-dir` profile (the
proven `seed_profile.py`: Scratch + repo + missing project, and the
"Rich rendering verification" conversation); the real store was
never edited. Operational note: a seeded instance launched in the
same breath as a real-app relaunch quit on its own ~36 s in
("App quitting — stopping Grok Build task"); relaunching it after
the real app had settled stayed up. With both instances alive, the
computer-control window list binds to one instance of the bundle —
the seeded window only became selectable once the real app was
closed, and vice versa.

**Defect 1 — Mermaid node labels: STILL BROKEN (FAIL).** In the
seeded conversation, the flowchart renders its three boxes and
arrows with **empty boxes in both dark and light themes**
(screenshots inspected at 3× zoom; no "Start" / "Render" / "Done"
text anywhere). CDP DOM inspection on the installed build shows why
the #41 fix was not enough: the three `<foreignObject>` elements now
survive sanitization (before #41 there were none), but each one is
**empty** — `<foreignObject width="120" height="20"></foreignObject>`
— with zero `<text>` elements and no label text anywhere in the
document. DOMPurify admits the `foreignObject` tag but still strips
the label HTML inside it (the `<div>`/`<span class="nodeLabel">`
content Mermaid generates). The #41 regression test asserted the
tag survives; it did not assert the label content survives, so the
suite stayed green while the user-facing defect persisted. #41 was
necessary but insufficient. A real fix has to get the label content
through the sanitize in the foreignObject context (or switch the
diagram renderer to SVG text labels) and the regression test must
assert the rendered label text, not the wrapper tag. Shiki
highlighting and KaTeX typesetting were re-confirmed correct in
both themes in the same conversation.

**Defect 2 — Browser Agent header: PASS.** Real app, real window
width, zoom-verified: "Grok Browser Agent" title and the "Browser
Use loop · 0 WebMCP/page tools" subtitle are stacked on separate
lines with a clear gap (no "AgentBrowser" run-together), and the
model chip truncates with a real ellipsis ("tess-4.5-26b-a3b-p…")
with the chevron sitting clear of the text instead of touching the
last character.

**Defect 3 — Workspace loading flash: PASS (minimum criterion).**
Switching projects Scratch → Grok-Build-Desktop-App in the seeded
instance populated the file tree correctly, and no false "No files
found in this workspace" message appeared at any observed point.
The "Loading files…" frame itself was not captured: the tree
populated within ~400 ms of the click, faster than the screenshot
round-trip, so the loader's visual state rests on the code path and
the absence of the false message rather than a captured frame.

**State left behind.** All seeded instances closed; the throwaway
profile `/tmp/gbd-seed2` deleted; the real app (pid 12857) left
running from the `b7aa6df` build with the Browser panel open; no
state-changing clicks were made in the real app (navigation and
scrolling only); no LM Studio models were loaded or unloaded; no
Telegram sends. Outstanding after this addendum: the Mermaid label
content fix described above — the only one of the three cc-9
defects not closed.

## Addendum — UI/UX overhaul (2026-11-30, Duckets' order)

Duckets graded the modernized app's UI/UX "terrible … very bad and
hard to use/handle" and ordered a redesign informed by similar apps.
Phase A produced a full audit (30 screenshots, dark + light; the app
graded 2/5 overall — navigation 1/5, copy voice 1/5, Scheduled 1/5,
Workspace 1/5) and the redesign spec in `docs/UX-REDESIGN.md`
(PR #43). Note the cc-9 addendum above predates the fix run: its one
outstanding defect (Mermaid labels) was closed by PR #41, and its
sibling defects by PRs #42 and #45.

Phase B shipped, all with CI green on macOS + Windows:

- **#44 — UX-1 shell & navigation.** One grouped Astryx SideNav
  (Work / Automate / Agent / Connect + Projects + Settings pinned in
  the footer; collapse = icon rail of the same component), the
  PanelHeader framework, the palette rebuilt on Astryx
  CommandPalette (all 13 destinations + Settings — the old list
  silently cut Settings at 12), a status bar with StatusDots and a
  live run indicator, and the phase-number strings deleted from
  `sections.ts`.
- **#46 — UX-2 Agents.** Transcript events are parsed, never dumped:
  plan events render as a checklist, tool events as one-line
  expandable rows (consecutive duplicates aggregate ×N), usage as a
  compact footer, thinking as a labelled collapsed block. Sessions
  list gained search, cleaned one-line titles and relative time; the
  inspector was rebuilt on MetadataList; the composer queue is
  removable chips; the empty state offers starter prompts.
- **#47 — UX-3 data panels.** Runs became master–detail with the
  shared status taxonomy; the Scheduled create form was surfaced
  (it existed in the backend with no UI) with cadence presets and
  relative next-run times; Extensions, Plans and Memory were brought
  onto the same header/metadata/plain-copy conventions. One read-only
  backend addition: `readAgentflowPlanBody` for plan detail.
- **#48 — UX-4 Settings & consistency.** Settings gained an internal
  section nav (Health first; the palette's "Check app health" lands
  there), providers became compact rows with in-place edit, and
  Runtime, Telegram, Workspace, Review and Terminal were aligned
  (PanelHeaders, plain copy, cause-and-remedy errors).
- **#51 — UX-4b Browser.** PanelHeader, StatusDot session state, and
  a dismissible Banner with cause + remedy when host browser control
  is unavailable.
- **#50 — Sidebar regression fixes.** Duckets reported the redesigned
  sidebar had regressed. A source comparison against the pre-redesign
  shell (78cafa1) confirmed two losses — the ≤760px drawer behaviour
  (an opened nav crushed the main area in-grid) and the footer
  shortcut hints (⌘K palette · ⌘B sidebar) — and both were restored.
  Verified NOT regressed: default open state, ⌘B/reducer behaviour,
  auto-collapse logic, total expanded chrome (260px vs the old
  268px rail + sidebar), Settings pinning, missing-project handling.

Unit tests grew 356 → 397 across the overhaul. Deltas vs the spec
are recorded in `docs/UX-REDESIGN.md`.

## Addendum — Mermaid labels, round 2 (PR #52, merged `bd23c98`)

PR #41's fix did not hold. Session cc-11's CDP inspection of the
installed build found the three `<foreignObject>` elements surviving
sanitization with width/height set but **zero children and zero
`<text>` elements in the document**: DOMPurify admits the wrapper tag
but strips the label HTML Mermaid puts inside it
(`<span class="nodeLabel"><p>Start</p></span>`). The #41 regression
test asserted the wrapper tag's presence, not label content — which
is why CI stayed green while the defect persisted.

**Root cause, round 2.** `rich-render.ts` set only the
diagram-scoped `flowchart: { htmlLabels: false }`. Mermaid 12
deprecated that key in favour of the root-level `htmlLabels`, and in
the pinned 12.4.0 build the scoped key alone no longer takes effect.
Verified empirically in Chromium against the pinned build, rendering
`graph TD / A[Start] --> B[Render] / B --> C[Done]`: scoped-only →
3 foreignObject, 0 text elements; root `htmlLabels: false` →
0 foreignObject, one `<text>` per label; defaults → foreignObject.

**Fix.** The initialize config now lives in a pure
`mermaidConfigFor(dark)` helper in `rich-content.ts` and sets
`htmlLabels: false` at the ROOT (the deprecated scoped key is kept
alongside — one flowchart shape path still reads it directly for
label positioning). Labels render as native SVG `<text>`, which
survives DOMPurify as ordinary SVG content in both themes.
`RICH_SANITIZE_OPTIONS` is unchanged (the `foreignObject` allow-list
stays for diagram types that still emit it); the diff is confined to
the rich-rendering path.

**Strengthened regression tests.** (1) A config contract test:
`mermaidConfigFor` must return root `htmlLabels === false` for both
themes. (2) A sanitize test that runs the real DOMPurify with the
app's real `RICH_SANITIZE_OPTIONS` (DOM via `linkedom`, added as a
devDependency) over a verbatim mermaid@12.4.0 fixture
(`fixtures/mermaid-flowchart-svg-labels.svg`) and asserts the actual
label text — Start / Render / Done — survives inside `<text>`
elements. Desktop unit suite 398/398; `typecheck:react` clean;
CI green on macOS + Windows.

**Vision verification (session cc-15, installed build from
`bd23c98`).** Seeded throwaway `--user-data-dir` profile, "Rich
rendering verification" conversation, personally inspected at full
window and at 3× crop: **dark theme — Start / Render / Done labels
crisp and legible** inside the nodes, arrows correct; **light
theme — same, dark text on the lavender default-theme fill**.
Shiki highlighting and KaTeX (inline + display integral) verified
correct in both themes. No observation was safety-flagged. The
throwaway profile was discarded and the seeded instance closed;
the real app and its store were not touched.

---

## Addendum — DeepSeek Harness pass (2026-11-30, PRs #55–#61)

Duckets' direction (2026-11-30 23:25 ET): "look at deepseek harness
github and use that to help make it more like that but keep it based
on grok-local". The study is `docs/DEEPSEEK-HARNESS-STUDY.md`
(PR #55, merge `509969b`): the repo is **deepseek-ai/deepseek-harness**
(the official DeepSeek Harness, `dsh` — an agent runtime whose
desktop app is an Electron shell around its web client, the same
product shape as this app). Twenty patterns were mapped; the
borrowed ones are presentation patterns only. grok-local remains
the engine throughout — ACP transport, `~/.grok-local`, SystemOne/D1,
LM Studio, offline-first. Nothing was vendored, no engine was
swapped, no DeepSeek API dependency exists.

**Borrowed and shipped.**

- **P1/P2/P3/P4 — the transcript reading model** (PR #56, merge
  `83807f6`). Adjacent thought/tool/phase entries fold into process
  groups whose headers are generated activity summaries: ACP tool
  kinds classify into DSH-style categories with running/closed verb
  forms ("Reading files" → "Read files"; "Running commands ·
  pnpm test" live), ranked top-three in the closed title, counts
  counting calls (including the existing ×N aggregation). Replies,
  plans, usage and errors stand alone. Finished turns close with a
  "Completed in 1m 23s" / "Failed after …" footer; failed turns
  never fold. A live "Working · Ns" tail indicator runs under the
  streaming turn. A Work details setting (Standard/Detailed,
  persisted as `ui.workDetails`) controls default fold state.
  `summarizeToolUpdate` also reads `rawInput` now, so live detail
  lines name the actual command/path.
- **P5 — publication cadence** (PR #61, merge `66aa26e`; replaces
  #57, which GitHub auto-closed when its stacked base branch was
  deleted by the #56 merge — same commits, rebased onto main).
  Streaming chunks (text/thought/phase/plan/tool-update) publish
  through a `requestAnimationFrame` coalescer — one transcript state
  write per frame instead of one per chunk. Structural updates stay
  immediate: usage and errors bypass the buffer; the end handler,
  the send error path and `persistRun` flush first, so a saved
  thread can never miss its final chunks.
- **P8 — context pressure meter** (PR #58, merge `50d0c24`). The
  inspector shows the last provider-reported prompt size (latest
  usage event's input tokens) over the selected model's context
  window, captioned "· last prompt". Absent when either number is
  unknown — a measurement, never an estimate. Danger color at 85%+.
- **P7 (presentation half) + P16** (PR #59, merge `50706ab`). The
  permission card names the tool call it decides — "Allow Read
  file — src/App.tsx?" — from the `toolCall` payload the request
  already carried. The composer gained the double-Escape stop: two
  Esc presses within 500 ms cancel the run; one never does.
- **P10 — reading reminders** (PR #60, merge `9398178`). A session
  is unread when its `updatedAt` passes the watermark the user last
  acknowledged and it is not the open session; watermarks persist
  as `ui.readMarks`; the first run seeds everything read so history
  never opens as a wall of dots.

Desktop unit tests 398 → 428 across the pass (grouping, coalescer,
pressure, double-Escape, read-state all covered); `typecheck:react`
clean; CI green on macOS + Windows for every PR.

**Deliberately not borrowed.** P9 compaction checkpoints (no GBD
data source yet — nothing in the ACP v1 stream marks one; a watch
item, not a build). P11's archive half (pin shipped earlier; archive
needs a main-process store decision). P12 Trajectory (the Runs event
tail covers the audit use). P13 open-beside (only a slice applies;
deferred). P14 plan-mode review, P15 structured questions, P17
steering semantics — engine-level: grok-local's ACP is v1-only (see
`docs/ACP-V2-READINESS.md`), so these are recorded as not applicable
rather than faked. P18–P20 (plugin architecture, host-generated
titles, subagent conversations as tabs) — out of scope or engine
territory; P20 leaves a named gap: main receives
`GrokAcpSubagentEvent` but the React renderer does not surface
subagents yet. The unread failure tint from P10 was not faked:
summaries carry no last-turn outcome, so there is nothing honest to
tint with. Follow-up: record run outcome on the stored thread at
save time, then tint.

**Vision verification (session cc-16, installed build from
`9398178`).** `install:mac` relaunched the real app, and the
computer-use layer binds that instance, so verification ran on the
real app with its stored conversations — the seeded-profile
instance could not be bound while the real one runs, and its
profile was discarded unused. No live run was started: Tess Prime
Splash was loaded but GENERATING for Duckets' own grok-local
session, and a competing desktop run is exactly the collision that
cancelled his model load earlier in the evening. Verdicts, dark
theme: the Work details control is present in the Agents toolbar
with both options (switching to Detailed could not be completed
through background input — the native popup enumerates both
options but would not commit a selection; the setting's store
round-trip is the same proven mechanism as theme mode, and the
fold defaults are unit-tested — partial verdict); a stored turn's
reasoning folds into a "› Analysis completed" process group,
expands on click to reveal the thought rows inside the group body,
and the reply reads clean beneath it — PASS; the sessions list
shows no unread dots after the first-run seed — PASS. Not
exercised: tool-category titles ("Read files and ran commands"),
the turn footer, the live tail indicator and the context meter —
the stored threads predate ACP tool/usage payloads, and the live
path was deliberately not run (above). Those four rest on their
unit tests until a session can be driven while no user run is
live. Light theme was not re-shot: the session was cut short when
input started being held for the user's own typing; the DSH CSS
uses theme variables exclusively (no hard-coded colors), and the
underlying redesign was verified in light in the UX pass.

## Chat overhaul (2026-12-01, PRs #63–#66)

Duckets' verdict on the post-redesign chat ("the ui for the chat is
terrible the chat box is bad the whole ui/ux is bad"), plus "look at
how other apps do it" and "also it needs to use significantly less
ram and system resources". The full competitor teardown and audit
(defects D1–D12, patterns C1–C14, resource baseline + targets) is
`docs/CHAT-COMPETITOR-TEARDOWN.md`.

The anatomy now: ChatGPT's skeleton (centered 800 px measure, user
turns as right-aligned bubbles, assistant turns bare, capsule
composer, no header bar) + Claude's composer discipline (one card,
controls inside it, attachments previewed inside it, model visible
by default) + the DSH reading model from the previous pass. Cursor
and Zed contributed the framing — chat as the primary workspace,
chrome that recedes.

- #63: teardown doc + `chat-layout.ts` helpers/tests; transcript
  turns rebuilt (role headings deleted, user bubbles sized to
  content, ~30 px turn rhythm, 15 px/1.65 body type,
  stick-to-bottom streaming with an 80 px threshold, Working tail
  in the flow).
- #64: composer card — centered 800 px column, auto-growing input
  (42 → 208 px cap), model picker inside the card capped at
  240 px, single primary-action slot (Send disabled when empty;
  Queue secondary + Stop while running).
- #65: chrome diet — inspector closed by default and persisted
  (`ui.inspectorOpen`), slim transparent toolbar, quiet sessions
  header; StatusBar poll backoff 30 s → 180 s while hidden
  (`poll-policy.ts`). Carries a correction: the poll body already
  no-oped while hidden — the audit's original wording overstated
  it, and both the doc and PR #63's description were corrected.
- #66: bundle diet R1 — node-pty prebuild pruning on both
  packaging routes, proven against the installed payload:
  node-pty 63 MB → 5 MB; installed bundle 372 MB → ~314 MB
  projected (target was ≤ 320 MB).

Tests: unit 428 → 441, scripts 3 → 7, `typecheck:react` clean on
every PR; CI green (macOS + Windows) before every merge.

**Verification pending at ship time.** Tess Prime Splash was
PROCESSINGPROMPT for Duckets' own grok-local session and the
machine was at ~92% CPU, so no install, relaunch, or GUI session
was run. The pending session measures the *current* installed
build's process tree first (`top -o mem` footprints; targets: idle
tree ≤ 500 MB, hidden-window CPU ≤ 1% over 60 s), then installs
main and re-measures with the same method, with before/after chat
screenshots (dark + light; empty state, long stored conversation,
composer idle/typing/queued) vision-inspected.
