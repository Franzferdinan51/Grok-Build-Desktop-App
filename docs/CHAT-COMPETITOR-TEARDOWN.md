# Chat competitor teardown + GBD chat audit

Ordered by Duckets 2026-12-01 00:16–00:17 ET: *"The ui for the chat is
terrible the chat box is bad the whole ui/ux is bad"* and *"look at how
other apps do it"*. This doc is the evidence base for the chat-surface
overhaul (PRs `ux/chat-*`). It follows the DeepSeek Harness study
(`docs/DEEPSEEK-HARNESS-STUDY.md`), whose reading-model patterns
(process groups, turn footers, live tail, frame-coalesced streaming)
are already in the app and are **kept** — what follows is about the
chat *surface*: column, turns, composer, chrome.

Sources are web research (measured design references, vendor docs and
release notes, UX teardowns) plus the DSH study in this repo. No
third-party app was installed or run on the Mac.

## Pattern table

| # | Pattern | Who does it | Evidence |
|---|---------|-------------|----------|
| C1 | One centered conversation column of fixed measure; the composer is the **same width** as the column and pinned under it | ChatGPT (measured: 768 px column, composer 768 × 52 px, centered, ~206 px of canvas each side at 1440 px); Claude (centered card column) | ChatGPT UI design reference, measured from a live session (layout skeleton §1, composer §3) |
| C2 | Composer is **one rounded card/capsule** containing the input and all its controls — not a textarea with buttons parked outside it | ChatGPT (capsule, radius 28 px, surface `#212121`, no border, + left, model + send right); Claude (card, `--cds-radius-composer: 20px`, dedicated composer shadow tokens); VS Code Copilot (model / mode / effort chosen in a row belonging to the message box) | ChatGPT reference §3; Claude design tokens (radius/shadow); VS Code chat docs via Wingman panel description ("Choose the model, the mode and the reasoning effort below the message box") |
| C3 | Input starts at one line and **grows** with content up to a cap | ChatGPT (52 px empty state, grows for multi-line); Claude (card grows, attachments preview inside the card above the text) | ChatGPT reference §3; Claude composer teardown (attachments section) |
| C4 | **User = right-aligned bubble sized to its content; assistant = bare prose on the canvas.** No role-name headings anywhere | ChatGPT (measured: user bubble bg `#323232d9`, radius ~20 px, padding ~16/13 px; assistant bare, 16 px / 26 px line-height, paragraph gap 17–20 px) | ChatGPT reference §4 |
| C5 | Generous turn rhythm: ~44 px from user bubble to the reply's status line, ~63 px before the next user turn | ChatGPT (measured vertical rhythm) | ChatGPT reference §1 |
| C6 | Reading typography: 16 px body, line-height ~1.6, muted secondary text, one accent colour, "controls that never shout" | ChatGPT (measured type + palette); Claude (same calm register) | ChatGPT reference §7–§9 |
| C7 | **No header bar over the conversation** — chrome recedes to a title + one or two quiet icons | ChatGPT (no visible header; two ~17 px icons top-right); Zed (agent-panel tab chrome auto-hides unless the panel is focused, "reclaiming horizontal space") | ChatGPT reference §1; Zed discussion #42381 (tabbed agent threads) |
| C8 | Context / deliverable panes are **on-demand**, opened beside the chat when needed — never a permanent third column | Claude Artifacts (split pane opens from an in-thread card; chat stays left, composer stays live); ChatGPT (no third column at all) | Claude Artifacts UX teardown |
| C9 | Approvals and questions appear **in the transcript flow**, attached to the work they concern | VS Code Copilot ("Approvals and questions from the agent appear in the transcript. Tool calls and the agent's reasoning are folded"); DSH P7 (approval attaches to the tool call's row — already borrowed by GBD's permission card copy) | VS Code chat (Wingman panel description); DSH study P7 |
| C10 | Agent steps read as labelled, folded process inside the flow (category labels, todo/plan in chat) | Windsurf Cascade (Action Log steps `[READ]` `[EDIT]` `[SEARCH]` `[TERMINAL]`; internal todo list inside the conversation); DSH process groups (already in GBD) | Windsurf workbench patterns memo; DSH study P1 |
| C11 | Model (+ effort where it exists) is **visible in the composer before the first keystroke**, on the control row, kept separate from attach/mode toggles | Claude ("Sonnet 4.6 and Low effort show before the first keystroke… model on the right, + on the left"); VS Code (redesigned model picker managing effort levels and context windows); ChatGPT (model selector inside the capsule, right side) | Claude composer teardown; VS Code 1.142 release notes |
| C12 | **One send/stop slot**: send appears when there is something to send; while running, the same slot becomes stop | ChatGPT (voice slot becomes the send arrow with text; send becomes the stop square); Claude ("Send affordance appears when content is ready") | ChatGPT reference §3 + timing notes; Claude composer teardown |
| C13 | Streaming **sticks to the bottom** while the reader is at the bottom and releases the moment they scroll away; long work carries a quiet status line ("Worked for 1m 58s") | ChatGPT (status line above long replies; GBD already has the DSH equivalent — turn footer + live tail); Cursor/Grok Build Agents Window (chat is the primary workspace, sessions listed with status in the sidebar) | ChatGPT reference §3–§4; Cursor 3 release notes / Agents Window reviews |
| C14 | The chat is the **primary workspace**, sessions a quiet status list beside it — not three equal columns competing | Cursor 3 Agents Window ("the chat window is no longer a sidebar. It's the primary workspace"); Zed agent panel (one panel: thread + message editor) | Cursor 3 reviews (dev.to, Studio Mader); Zed agent panel docs (DeepWiki) |

## GBD chat audit — named defects (main `6dff813`)

Measured against the table, from `AgentsWindow.tsx` + `globals.css`:

- **D1 — The composer is three disconnected pieces.** A flat strip
  (`.composer`) on the section background, a plain bordered
  `<textarea rows={3}>` with a manual drag-resize grip, then a
  *separate* row underneath holding a raw native `<select>` and the
  Send/Stop buttons. No card, no radius/shadow treatment, no
  focus state, no auto-grow: a one-line message wastes three lines,
  a long one scrolls inside a fixed box. Violates C2/C3.
- **D2 — The composer is wider than the conversation.** The
  transcript is capped at ~860 px (rows padded with
  `calc(50% - 430px)`) but the composer strip spans the full
  `.agents-main` width edge-to-edge, so you type in a box noticeably
  wider than the text you are reading. Violates C1.
- **D3 — Every message wears a name tag.** Each turn is headed by a
  bold "You" / "Agent" label, and the user message is a full-width
  muted slab (`.msg-user` block) — the transcript reads as a labelled
  log dump, not a conversation. Violates C4.
- **D4 — Turn rhythm is ~12 px.** Virtual rows pad 6 px top/bottom;
  competitor turn gaps are 44–63 px (C5). Combined with D3, long
  sessions read as one dense wall.
- **D5 — Body text is 14 px / 1.55.** `.md` sits below the 16 px /
  ~1.6 reading standard of C6; agent replies — the product's main
  output — are the smallest-feeling text on screen.
- **D6 — There is no scroll management at all.** No stick-to-bottom,
  no scroll-on-send (grep: zero `scrollTo`/`scrollTop` handling in
  `AgentsWindow.tsx`). Send a prompt and the view stays where it
  was; streaming does not follow. Violates C13.
- **D7 — The context inspector is a permanent third column.** Open
  by default at 210 px (230 px sessions + 210 px inspector + chat);
  at the 1100 px breakpoint the chat is squeezed between both. The
  chat never owns the screen. Violates C8/C14.
- **D8 — The toolbar is a heavy bar that duplicates the sidebar.**
  A full surface-coloured `.agents-toolbar` repeats the session
  title the sessions list already shows selected, and gives a
  labelled "Work details" select bar-level prominence. Violates C7.
- **D9 — The model picker is an unstyled native select** whose
  options embed "● loaded · 256k ctx", so the control stretches to
  the longest model id with no truncation, inside the row it shares
  with Send/Stop. Violates C11's "visible but quiet".
- **D10 — Send is always enabled, even with an empty draft**, and
  while running, Send merely relabels to "Queue" next to a separate
  destructive Stop — there is no single obvious primary-action slot.
  Violates C12.
- **D11 — The live "Working · Ns" indicator is absolutely
  positioned** off the virtualizer's total size, so it jumps as rows
  re-measure during streaming instead of sitting in the flow.
- **D12 — The empty state is an absolutely-positioned overlay**
  (`position:absolute; pointer-events:none`, with a
  `pointer-events:auto` patch on its buttons) floating over the
  scroll area — fragile layering for the first thing a new user
  sees.

## What the rebuild does (mapping)

- Column: one measure (800 px) shared by transcript rows, the
  permission card and the composer (C1). 800 rather than ChatGPT's
  768 because agent transcripts carry code and diffs.
- Turns: role headings deleted; user turns become right-aligned
  bubbles sized to content; assistant turns stay bare prose; body
  type rises to 15 px / 1.65; turn padding grows to a ~30 px rhythm
  (C4/C5/C6).
- Scroll: threshold stick-to-bottom (stick while within 80 px of
  the bottom; release on scroll-away; always stick on send and on
  opening a thread) (C13). The Working tail moves into the flow.
- Composer: one card (16 px radius, hairline border, focus-within
  elevation) holding attachments, the auto-growing input (1 line →
  ~200 px cap), and an inside control row — model select left
  (truncated, quiet), single send/stop slot right, Queue as the
  secondary action while running (C2/C3/C11/C12). Queue chips and
  the @-mention list live in the same column, above the card.
- Chrome: toolbar slims to a 40 px hairline row (title + Work
  details + context toggle); sessions header quiets down (C7).
- Inspector: closed by default, toggle (button / Cmd+.) persisted —
  an on-demand side detail, not a third column (C8/C14).
- Kept, untouched in behaviour: DSH process groups + activity
  summaries, turn footers, Work details, unread markers, permission
  cards naming their tool call, double-Esc stop, @-mentions, prompt
  queue, rich rendering (Shiki/KaTeX/Mermaid).

**Anatomy the result most closely follows:** ChatGPT's skeleton
(centered measure, capsule-card composer, bubble/bare turn split,
no header) with Claude's composer discipline (controls inside the
card, model visible by default, calm defaults) and the DSH reading
model GBD already had for agent process. Cursor/Zed contribute the
framing — chat as the primary workspace, chrome that recedes —
rather than surface details.

## Resource baseline + diet (Duckets, 2026-12-01 00:19 ET)

*"also it needs to use significantly less ram and system resources"*

### Measured baseline (2026-12-01 ~00:20 ET, inspection only)

- **Runtime:** the installed app was **not running** at measurement
  time (zero processes; `grok-local`'s TUI was the only Grok process
  on the machine). No honest idle-footprint "before" number exists —
  none was ever recorded with `top -o mem` — and launching the app
  to invent one was not done while the owner's own session was live.
  The verification window (below) measures the *current* build first,
  then the new build, same method, same machine: that is the
  before/after.
- **Installed bundle (measured on disk): 372 MB**, of which:
  - 276 MB — Electron/Chromium framework (fixed cost of the shell;
    not addressable by app code).
  - 96 MB — Resources, of which the app payload is 94 MB:
    - `node_modules` 80 MB — **node-pty alone is 63 MB, and 58 MB of
      that is `prebuilds/win32-arm64` (28 MB) + `win32-x64` (30 MB)
      inside a macOS install.** The darwin prebuilds the app actually
      loads total 200 KB. `scripts/package-local.mjs` copies the
      package wholesale (and electron-builder's `asarUnpack` does the
      same for release builds, in both directions).
    - playwright + playwright-core ~17 MB (Browser Agent runtime).
    - built `out/` 15 MB.

### Code-level hog inventory (verified in source, not assumed)

| Candidate | Verdict |
|---|---|
| StatusBar probes | **Mostly handled already** (corrected during implementation — see the correction note below): the poll *body* no-ops while the window is hidden and refreshes on re-show; only the bare 30 s timer tick still fired while hidden. R2 backs that tick off to 180 s. |
| node-pty bundle weight | **Real (disk/page-cache).** 58 MB of foreign-platform prebuilds per install, above. |
| Inactive panels mounted | **Not a hog.** `AppShell` mounts one lazy `Panel` at a time (Suspense split since PR #15). |
| Transcript DOM | **Bounded.** The transcript is virtualized (overscan 4); full history lives in state but DOM does not grow with it. Streaming is frame-coalesced (DSH-3). |
| Terminal scrollback | **Bounded.** xterm default 1000 lines/tab; tabs stay mounted inside the Terminal panel only. |
| Workspace watcher | **Scoped.** One recursive `fs.watch` (FSEvents on macOS) on the active workspace, replaced on switch. |
| Agents 1 s ticker | **Scoped.** Runs only while a run is live. |
| Main-process timers | Telegram ensure-poll 15 s (unref'd state check) + scheduled-tasks tick 15 s (functional) + update check 6 h. Not the problem. |
| Gateway when idle | Separate opt-in process (not part of the desktop tree); not running at baseline. |

### Diet changes in this pass

- **R1 — Prune foreign prebuilds at install/package time.**
  `package-local.mjs` deletes every `node-pty/prebuilds/*` entry that
  is not the host `${platform}-${arch}` after copying; the
  electron-builder config excludes other-OS prebuilds per platform.
  Target: macOS bundle **372 MB → ≤ 320 MB**.
- **R2 — Visibility-aware status polling.** 30 s while the window is
  visible; **180 s while hidden**, with an immediate refresh on
  becoming visible again. Target: hidden-window status probes
  **2/min → ≤ 0.35/min**, and no change to visible freshness.
- Runtime targets, to be verified on the installed build in the
  verification window (same `top -l 1 -o mem` footprint method,
  current build measured first): **idle total process-tree
  footprint ≤ 500 MB; hidden-window CPU ≤ 1% averaged over 60 s.**
  Any miss is reported as a miss, with the per-process table.

No diet change touches the chat rebuild's responsiveness: the
transcript stays virtualized + frame-coalesced, and polling backoff
applies only while the window is hidden.

### Correction (same night, found during implementation)

The StatusBar row above originally claimed the status probes run
while the window is hidden. They do not — `StatusBar.tsx` already
early-returns on `document.hidden` and refreshes when the window
reappears. What ran while hidden was only the 30 s timer tick
itself. R2 (PR 3 of the series) narrows to the true remainder: the
timer backs off to 180 s while hidden via `poll-policy.ts`, and the
target is restated as a wakeup-rate target. The rest of the
inventory was re-verified in source before this correction was
written.
