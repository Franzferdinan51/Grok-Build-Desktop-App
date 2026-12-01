# UX Redesign — Grok Build Desktop

Ordered by Duckets 2026-11-30 22:07 ET: *"the UI/UX is terrible on this app
i want you to look at other similar apps and try and bring us inline with
something way better … the UI/UX on this application is very bad and hard
to use/handle."* Executed under his standing discretion grant ("do
whatever is the best for the app").

## Implementation status — implemented 2026-11-30

Shipped on `main` via PRs **#44** (UX-1 shell & navigation), **#46**
(UX-2 Agents), **#47** (UX-3 data panels), **#48** (UX-4 Settings &
consistency) and **#51** (UX-4b Browser). After Duckets reported the
new sidebar had regressed, a source-level comparison against the
pre-redesign shell confirmed and fixed two losses in **#50**: the
≤760px drawer behaviour and the footer shortcut hints.

Deltas from this spec, recorded honestly:

- The palette has no "Refresh view" action — there is no uniform
  per-view refresh mechanism to bind it to.
- Extensions detail is an inline expanding card, not a Drawer.
- The narrow-window sidebar is the shared collapse reducer plus a
  ≤760px drawer CSS rule (restored in #50), not a separate component.

## Evidence base

- **Own-app audit (Phase A):** every view screenshotted in dark + light
  and graded by vision. Overall **2/5**. Navigation model 1/5, copy voice
  1/5, Scheduled 1/5, Workspace 1/5. Full audit + screenshots:
  `~/workspace/grok-build-desktop-ux-audit/AUDIT.md` (Juno workspace).
- **Competitor teardowns (Phase A research, sources cited per pattern):**
  Cursor / Grok Build Agents Window + Grok Build TUI, Windsurf→Devin
  Desktop, Zed, VS Code + Copilot agent mode, and a cross-cutting pass
  over Claude Code, Codex, Amp, Warp, Continue, Aider. Every major choice
  below names the pattern it steals and from whom.

## The diagnosis in one paragraph

The app is functionally broad and presentationally a developer debug
console: the UI text is written to the person who built it (IPC names,
store keys, migration phase numbers, commit hashes), the same 13-item
menu is presented four different ways, half the views are text walls and
the other half are 60–85% empty void, errors name no cause and no remedy,
and the transcript — the product's core surface — renders plan, tool and
usage events as raw JSON dumps. Astryx ships 174 components; the app
hand-rolls nearly everything with raw CSS classes and uses ~7 of them
(VStack/HStack/Heading/Text/Card/Button/TextInput family). The redesign
is therefore mostly *subtraction and adoption*: one navigation model,
one panel framework, Astryx's real components (SideNav, CommandPalette,
Chat family, EmptyState, Badge, StatusDot, MetadataList, Skeleton,
SegmentedControl, Collapsible), and copy rewritten for the user.

## Design principles

1. **Attention is the scarce resource; hierarchy is sorted by "blocked
   on the human."** Needs-input floats first everywhere (Grok Build TUI
   Agent Dashboard; Cursor Working/Needs Attention/Unread filter).
2. **One status taxonomy everywhere** — Running / Needs input / Idle /
   Completed / Failed / Stopped — shared by session rows, run rows,
   badges and the status bar (Claude Code agent view and Warp's Agent
   Management Panel converged on the same ~6 states independently).
3. **One navigation model.** A menu that exists in two widths of the
   same component is fine; the same menu as three separate components
   is not (audit finding: rail + hamburger sidebar + palette + per-view
   sidebars = one IA presented four ways).
4. **Every action reachable in ≤2 clicks** from where its context lives;
   every view has exactly **one primary action**, visually primary.
5. **The composer carries the session config** — model, mode, queue —
   at the point of dispatch, not in Settings (VS Code chat view, Claude
   Code desktop pre-send row, Zed message editor).
6. **Queue / Steer / Interrupt are three verbs** with three gestures,
   and the queue is visible and editable (Cursor's three send
   semantics; Claude Code's visible queue). Our backend queues today;
   the queue must stop being invisible.
7. **Transcript default = scannable.** Tool calls collapse to one-line
   summaries, thinking collapses to a labelled block, prose is
   measure-capped (~72ch) at 14px/1.55; expansion is one click
   (Claude Code's one-line tool records + expand; readability research:
   55–75 CPL, line-height 1.4–1.6).
8. **Errors state cause + remedy.** "Connection error" and "Problem"
   are banned as complete error messages (audit: Telegram banner,
   Health check).
9. **Empty states are entry points**: what this is, in user language,
   plus the primary action (Devin/Cursor empty-panel app cards; Codex
   suggested starter prompts). A bare fact ("No scheduled tasks.") is
   not an empty state.
10. **Copy is for the user.** Banned in UI text: IPC, preload, store
    keys, phase numbers, commit hashes, "ACP" (say grok-local),
    migration status, self-referential honesty notes. If a limitation
    must be stated, state its user consequence, not its cause in the
    codebase.
11. **Density and chrome discipline** (Zed): 1px separators, no
    decorative motion, hierarchy from the type scale — not from
    boldness alone. UI text and agent prose get separate sizes (Zed's
    `agent_ui_font_size` split).

## Target layout anatomy

```
┌──────────┬────────────────────────────────────────────┐
│ Sidebar  │  PanelHeader (title · 1-line description · │
│ (groups, │  primary action · secondary actions)       │
│ labelled,├────────────────────────────────────────────┤
│ collaps- │                                            │
│ ible to  │  View content (per-view anatomy below)     │
│ icon     │                                            │
│ rail)    │                                            │
├──────────┴────────────────────────────────────────────┤
│ Status bar: health dots+labels · run state · project│
└───────────────────────────────────────────────────────┘
```

- **Sidebar (Astryx SideNav), grouped:**
  - *Work* — Agents, Workspace, Review, Terminal
  - *Automate* — Runs, Scheduled
  - *Agent* — Extensions, Memory, Plans, Runtime
  - *Connect* — Browser, Telegram
  - *Projects* — the project list (existing switcher behaviour)
  - Settings pinned at the bottom.
  Collapse (hamburger / ⌘B, existing reducer) turns the *same* sidebar
  into an icon rail with tooltips — it is not a second menu. This
  deletes the current duplication where the rail and the sidebar are
  two components rendering the same 13 destinations.
- **PanelHeader framework** (shared component): Heading + optional
  one-sentence user-language description + right-aligned actions.
  Every view uses it; no view invents its own header, and no view's
  title hides inside a contextual sidebar (audit: Workspace/Review/
  Agents all did this).
- **Status bar:** left = StatusDot + short label per service
  (`grok-local 0.7.0`, `SystemOne pinned · thinking auto`,
  `LM Studio 2/29 loaded`); commit hashes move to Settings → Health
  and to tooltips. Right = live run indicator when a run is active
  (spinner + label, click → Agents) + active project + branch
  (Codex/Claude status-line pattern: glanceable, degradable,
  diagnostics on demand in Health).

## Design tokens & Astryx usage rules

- Layout from Astryx primitives (VStack/HStack/Grid) and components —
  no new hand-rolled CSS classes for anything Astryx ships: SideNav,
  CommandPalette family, Chat family (composer/message anatomy),
  EmptyState, Skeleton, Spinner, Badge, StatusDot, MetadataList,
  SegmentedControl, Collapsible, TabList, Tooltip, Kbd, Banner,
  AlertDialog (destructive confirms), Drawer (detail panes).
- Spacing on the Astryx scale only: panel padding 24, section gap 16,
  card padding 16, row padding 8/12. No magic px in new CSS.
- Type: Astryx `Text` types only. Transcript prose 14px / 1.55,
  max-width 72ch, centred column; UI text stays on the theme scale.
  Mono (theme font) reserved for code, paths, ids.
- Colour = state, not decoration: status taxonomy colours, diff
  green/red, mode tint on the composer when a non-default permission
  posture exists. Nothing else gets a colour.
- Existing globals.css classes shrink as components replace them;
  the `.agents-inspector *` !important hack goes away with the
  inspector rebuild (MetadataList wraps properly).

## Per-view redesign — ranked by user pain

### 1. Scheduled — was 1/5, a dead end (audit #1 pain)
- EmptyState with the primary action: **New schedule**. The create/edit
  form (already backed by `schedules:add` / `schedules:update` IPC)
  becomes reachable from the view itself in all states, not only when
  a schedule exists to edit.
- Form in user language: name, prompt, preset cadence (hourly / daily
  at time / weekdays at time / custom cron behind an "Advanced"
  disclosure), enabled Switch. No IPC vocabulary anywhere.
- Rows: name, cadence in words ("Daily at 09:00"), next run, last
  status Badge, Enable Switch, Edit, Run now, Delete (confirm).

### 2. Copy purge — every view (audit #2 pain; cross-cutting)
- Rewrite every description, hint, banner and placeholder in user
  language per principle 10. Worst offenders: Scheduled's IPC
  paragraph, Runtime's code-review comments, Settings' provider/MoA
  prose, Review's 90-word git tutorial (→ one-line hint + tooltips on
  Stage/Unstage), Agents' empty state ("ACP streaming, plan/tool/usage
  cards…"), Memory's "why you can't do anything here" framing.
- Palette loses the "Phase 2/3/4" badges (they were `sections.ts`
  phase strings rendered as hints — developer bookkeeping in the UI).

### 3. Navigation — was 1/5 (audit #3 pain)
- Grouped SideNav per the anatomy above; delete the duplicate
  sidebar-nav rendering; collapsed = icon rail of the same component
  with Tooltip labels (audit: rail glyphs for Workspace/Review/
  Extensions are near-identical — labels on hover are mandatory).
- ⌘K palette rebuilt on Astryx CommandPalette: groups Navigation /
  Actions / Theme; actions include New chat, Run health checks,
  Toggle sidebar, Refresh view; **no result cap that silently drops
  entries** (the old `slice(0, 12)` cut Settings — the 13th section —
  out of the palette entirely); footer with Kbd hints (↑↓ ↵ esc);
  dark-mode elevation fixed (shadow + popover surface).

### 4. Agents — was 2/5, the home surface (audit #5 pain)
- **Sessions list:** search input on top; full-width primary
  **New chat** button; rows = one-line ellipsis title, StatusDot with
  taxonomy state, relative time, message count; grouped by project
  when sessions span projects (Zed Threads Sidebar). Raw first-prompt
  titles get cleaned the way Runs titles already are.
- **Transcript:** centred 72ch column. User turns = tinted block;
  assistant prose plain. **Plan events render as a checklist**
  (entries with status icons — pending / in progress / done), never
  JSON. **Tool events render as one-line rows** (tool name + target
  summary + status), expandable to detail; consecutive identical
  tools aggregate ("Read 6 files") when the data allows. Thinking =
  collapsed block labelled with its first line. **Usage renders as a
  compact run footer** (tokens in/out · duration), parsed from the
  event — the raw JSON card is deleted. Errors = inline Banner-style
  card with the real message.
- **Inspector:** toggleable (header button + ⌘.), Astryx
  MetadataList; empty fields are omitted instead of rendered as "—";
  workspace path middle-truncates with a copy button; context usage
  becomes a ProgressBar when usage data parses; model shown once
  (it duplicated the composer).
- **Composer:** card-style (Astryx Chat anatomy): auto-growing input,
  placeholder "Ask grok-local…", control row *inside* the card —
  model picker (loaded dot + context size, as today), queue chip,
  Stop / Send right-aligned. **Queued prompts render as removable
  chips above the composer** (today the queue is a count in small
  text). While running, Send reads "Queue". A one-line shortcut hint
  (Enter / Shift+Enter / @) appears only under an empty conversation.
- **Empty state:** "What should we work on?" + the active workspace
  name + three suggested starter prompts as clickable chips
  ("Explain this codebase", "Find and fix a bug", "Review my
  uncommitted changes") that send on click (Codex onboarding pattern).
- **Permissions:** the inline card stays above the composer; it gains
  the request's scope text (command / file) when the payload carries
  it, option buttons in plain language, Deny as destructive.
- Session/run/chat terminology collapses to **session** in all copy.

### 5. Runs — was 2/5 (audit #8 pain)
- Master–detail: filterable list (search + status chips All / Failed
  / Completed / Running) at left, detail at right — no more
  full-width status pill per run or detail-below-the-list scrolling.
- Rows: status Badge (taxonomy colours — failed and completed stop
  sharing a grey), clean title, relative time, model, duration.
- Detail = MetadataList (status, model, started, duration, tokens,
  cost, workspace) + full prompt in a Collapsible + event tail.

### 6. Extensions — was 2/5 (audit #9 pain)
- Search input (filters across the active tab). Compact rows: name,
  one-line truncated description, source/status Badge. Click → detail
  Drawer with the full description. The six-tab model stays.
  "compatible" as the only repeated metadata is deleted.

### 7. Settings — was 2/5 (audit #10 pain)
- Internal section nav (SideNav): Appearance / Providers / MoA /
  App / Health — one click to any section, Health no longer buried
  under seven provider forms.
- Providers become a list: one row per provider (name, key-saved
  Badge, model id) with Edit expanding its form in a Collapsible.
- Health gets the palette action + first position in the nav order.
  Failing checks state cause + remedy where the probe knows it.
- "Still in the classic view" is rewritten: what isn't here yet, in
  user language, without migration narration. (Whether a one-click
  switch to the classic UI can be offered is decided in
  implementation — it currently requires a relaunch env var.)

### 8. Workspace / Review / Terminal — Workspace was 1/5
- Workspace header (PanelHeader): project name + path + labelled
  Refresh; editor empty state gains the workspace name and a
  "recent files" list if the data is already available.
- Review: PanelHeader in the main area ("Review" + branch + counts);
  tutorial paragraph → one-line hint; clean-tree state = EmptyState
  with an "Open Workspace" secondary action.
- Terminal: header drops "node-pty session · <absolute path>" for
  shell name + cwd basename + tab controls; light-theme surface
  keeps the terminal dark by design (noted, not a bug).

### 9. Runtime / Telegram / Browser / Memory / Plans — consistency pass
- Runtime: the Pins card stops stating each value twice (the
  SegmentedControl *is* the state; a caption under the control
  carries the "takes effect on the next run" caveat, not a 4-line
  paragraph). Health-style StatusDot + Badge language.
- Telegram: the error Banner shows the actual last error + last poll
  time (both already in the status payload); the step indicator
  derives all three steps from real state and marks the failing one;
  Remove token becomes destructive + AlertDialog confirm, visually
  separated from Reconnect / Pause.
- Browser: the host-control status card demotes to a dismissible
  Banner shown only when unavailable, with a real "Open Settings"
  button instead of directions in prose; "Running: no" → StatusDot
  + "Stopped"; suggestion chips sit directly above the composer.
  (Header layout itself is being fixed by the in-flight defect run;
  this pass rebases on top of it.)
- Memory: plain-language names + one line each on what the store is
  and which one the agent uses; Skeleton/Spinner loading states
  replace the bare "Probing…"; counts as MetadataList.
- Plans: rows gain relative dates and a detail view rendering the
  plan's Markdown when the plan IPC can return bodies (small
  read-only main addition if needed, flagged in implementation);
  filenames/UUIDs stop being titles when a heading exists.

### 10. Sidebar header clipping — VERIFY BEFORE FIXING
- The audit reports the Sessions header ("…essions") and Workspace
  header ("…es") rendering clipped under the rail. Both captures
  have the computer-use cursor overlay at exactly that corner, so
  this may be a screenshot artifact. Implementation must confirm
  live before changing layout; if real, it's a shell-grid bug and
  gets fixed in the shell PR.

## Interaction rules (apply to every view)

- ≤2 clicks to any action from its context; one primary action per
  view; destructive actions are visually destructive + confirmed.
- Keyboard: ⌘K palette, ⌘B sidebar, ⌘. inspector (Agents), Enter /
  Shift+Enter / Esc conventions unchanged in the composer; every
  icon-only button has a Tooltip and an aria-label.
- Loading = Skeleton/Spinner, never a bare word. Refresh buttons
  exist on every live-data view (audit: Runs/Plans lacked them).
- Dates are relative ("2h ago") with the full timestamp in a
  tooltip. Statuses always pair colour with a text label.

## What gets cut / merged / moved (record; stays functional)

- **Cut (pure chrome):** the duplicate sidebar-nav component; phase
  badges in the palette; commit hashes in the status bar; the
  Review tutorial paragraph; "Phase N" strings in `sections.ts`
  (the field itself goes).
- **Merged:** none of the 13 sections are removed — Duckets ordered
  Telegram/MoA/Browser first-class and every section carries real
  function. Grouping in the nav replaces merging.
- **Moved:** Health → first-class Settings section + palette action;
  usage → per-run transcript footer; version detail → Settings.

## Implementation plan (stacked PRs, CI green macOS + Windows each)

Sequenced around the in-flight defect-fix run (Mermaid labels,
Browser header, Workspace loading flash): UX-1 and UX-2 touch none
of its files and may start immediately; UX-3/UX-4 rebase on its
merges.

1. **UX-1 Shell & navigation:** grouped SideNav sidebar + collapse,
   PanelHeader component, status bar rebuild, palette rebuild,
   copy purge for shell strings.
2. **UX-2 Agents window:** sessions list, transcript rendering
   (plan checklist, tool rows, usage footer), inspector rebuild,
   composer + queue chips, empty state + suggestions.
3. **UX-3 Data panels:** Runs master–detail + filters, Extensions
   search + rows + drawer, Scheduled create surfacing + rows,
   Plans rows/dates, Memory framing + loading states.
4. **UX-4 Settings & consistency:** Settings section nav + provider
   collapse, Runtime pins dedupe, Telegram error detail + confirm,
   Review/Workspace headers + hints, Browser banner demotion.
5. **UX-5 Docs:** this spec marked implemented-with-deltas;
   MODERNIZATION.md addendum.

Tests stay green throughout; interaction logic changes (queue
chips, palette filtering, plan/tool parsing, usage parsing) get
unit tests in the existing pure-module style.

## Verification protocol (Phase C)

Reinstall via `install:mac`; ONE computer-use session: screenshot
every redesigned view in dark + light; vision-inspect each against
this spec (layout, hierarchy, spacing, legibility, no crowding /
truncation / run-together text); exercise switch-project, session
open, diff review, terminal, palette. Styling-level failures are
fixed and re-shot in the same run. Session ended explicitly; no
computer calls after.

## Explicitly out of scope

- No feature removals; no backend/IPC changes except a possible
  read-only plan-body fetch (flagged above).
- No new layouts system (Zed-style dual named layouts): the Agents
  focus toggle (⌘. inspector, collapsible sessions) is the scoped
  version of that idea for this pass.
- Tool-call density as a 3-way user setting (Cursor's Compact /
  Balanced / Detailed): collapsed-by-default rows deliver most of
  the win; the setting is a documented future option, not this pass.
- The classic (Solid) renderer: untouched.
