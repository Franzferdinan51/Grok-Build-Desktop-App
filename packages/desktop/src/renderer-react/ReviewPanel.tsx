/**
 * ReviewPanel.tsx — Phase 3 item 3: Diff Review.
 * Per-file list from the existing `workspace:git-changes` IPC, unified
 * diff rendered from `workspace:git-diff` via the hand parser in
 * diff-parse.ts (red/green lines, +/- counts per file once loaded).
 *
 * Accept/reject semantics — honest scope:
 *   File level (existing `workspace:git-action` IPC):
 *     Stage   = accept the whole file's changes into the git index.
 *     Unstage = remove the whole file from the index (working tree kept).
 *     Discard = drop the file's working-tree changes (main refuses
 *               untracked files; a confirm guards it here too).
 *   Hunk level (`workspace:git-hunk-action` IPC, main rebuilds the patch
 *   from a fresh working-tree diff — this panel only names the hunk):
 *     Stage hunk   = accept ONE whole hunk into the index.
 *     Discard hunk = reverse-apply ONE whole hunk out of the working tree
 *                    (same confirm pattern as file discard).
 *   Hunks are whole — no line splitting. Untracked files and already
 *   staged content stay file-level only, and there is no unstage-hunk:
 *   the hunks shown here describe unstaged changes only.
 */
import { useCallback, useEffect, useState } from "react"
import { Text } from "@astryxdesign/core/Text"
import { Heading } from "@astryxdesign/core/Heading"
import { Button } from "@astryxdesign/core/Button"
import { RefreshCw } from "lucide-react"
import { parseUnifiedDiff, type ParsedDiff } from "./diff-parse"
import { splitUnifiedDiff } from "../shared/hunk-patch.ts"
import { gitBadge } from "./file-tree"
import { notify, useShell } from "./store"
import { PanelHeader } from "./PanelHeader"
import { EmptyState } from "@astryxdesign/core/EmptyState"
import { useWorkspaceRoot } from "./WorkspacePanel"

type Change = { status: string; path: string; staged?: boolean }

export function ReviewPanel() {
  const root = useWorkspaceRoot()
  const setSection = useShell((st) => st.setSection)
  const [changes, setChanges] = useState<Change[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [diffs, setDiffs] = useState<Record<string, ParsedDiff>>({})
  const [rawDiffs, setRawDiffs] = useState<Record<string, string>>({})
  const [seq, setSeq] = useState(0)

  const refresh = useCallback(async () => {
    if (!root) return
    try {
      const list = await window.api.workspace.gitChanges(root)
      setChanges(list)
      setDiffs({})
      setRawDiffs({})
      setSelected((prev) => (prev && list.some((c) => c.path === prev) ? prev : list[0]?.path ?? null))
    } catch (e) {
      notify({ kind: "error", title: "Git status failed", body: e instanceof Error ? e.message : String(e) })
    }
  }, [root])

  useEffect(() => { void refresh() }, [refresh, seq])
  useEffect(() => {
    if (!root) return
    void window.api.workspace.watch(root).catch(() => {})
    const off = window.api.workspace.onChanged(() => setSeq((n) => n + 1))
    return off
  }, [root])

  useEffect(() => {
    if (!root || !selected || diffs[selected]) return
    let live = true
    window.api.workspace.gitDiff(root, selected).then((d) => { if (live) { setDiffs((prev) => ({ ...prev, [selected]: parseUnifiedDiff(d) })); setRawDiffs((prev) => ({ ...prev, [selected]: d })) } }).catch(() => {})
    return () => { live = false }
  }, [root, selected, diffs])

  const act = useCallback(async (path: string, action: "stage" | "unstage" | "discard") => {
    if (action === "discard" && !window.confirm(`Discard all working-tree changes in ${path}? This cannot be undone.`)) return
    try {
      await window.api.workspace.gitAction(root, path, action)
      notify({ kind: "success", title: action === "stage" ? "Staged" : action === "unstage" ? "Unstaged" : "Discarded", body: path })
      await refresh()
    } catch (e) {
      notify({ kind: "error", title: "Git action failed", body: e instanceof Error ? e.message : String(e) })
    }
  }, [root, refresh])

  const hunkAct = useCallback(async (path: string, hunkIndex: number, action: "stage-hunk" | "discard-hunk") => {
    if (action === "discard-hunk" && !window.confirm(`Discard hunk ${hunkIndex + 1} in ${path}? Only that hunk's working-tree changes are dropped. This cannot be undone.`)) return
    try {
      await window.api.workspace.gitHunkAction(root, path, hunkIndex, action)
      notify({ kind: "success", title: action === "stage-hunk" ? "Hunk staged" : "Hunk discarded", body: `${path} · hunk ${hunkIndex + 1}` })
      await refresh()
    } catch (e) {
      notify({ kind: "error", title: "Git hunk action failed", body: e instanceof Error ? e.message : String(e) })
    }
  }, [root, refresh])

  if (!root) return <div className="ide-empty"><Text type="supporting">No project open — add a project first.</Text></div>
  const current = selected ? diffs[selected] : undefined
  const selectedChange = changes.find((c) => c.path === selected)
  // Hunk actions only make sense for tracked files with a real
  // working-tree diff; untracked files (synthetic +only diff) and
  // hunk-less diffs stay file-level only.
  const selectedHunks = selected && selectedChange && selectedChange.status !== "??" && rawDiffs[selected]
    ? splitUnifiedDiff(rawDiffs[selected]).hunks
    : []

  return (
    <div className="review-shell">
      <div className="ide-header">
        <PanelHeader
          title="Review"
          description={changes.length === 0 ? "No changes in this project." : `${changes.length} changed file${changes.length === 1 ? "" : "s"}`}
          actions={<Button label="Refresh" icon={<RefreshCw size={14} />} onClick={() => void refresh()} />}
        />
      </div>
      <div className="review-grid">
      <div className="review-list">
        <Text type="supporting">Stage a file to include it in the next commit. Discard throws its changes away. Untracked files can only be staged or discarded whole.</Text>
        {changes.length === 0 ? <Text type="supporting">Working tree clean.</Text> : changes.map((c) => (
          <button key={c.path} className={`review-file${selected === c.path ? " review-file-active" : ""}`} onClick={() => setSelected(c.path)}>
            <span className={`git-badge git-badge-${gitBadge(c.status) ?? "M"}`}>{gitBadge(c.status)}</span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.path}</span>
            {diffs[c.path] ? <span className="review-counts"><span className="count-add">+{diffs[c.path]!.adds}</span> <span className="count-del">-{diffs[c.path]!.dels}</span></span> : null}
            {c.staged ? <Text type="supporting">staged</Text> : null}
          </button>
        ))}
      </div>
      <div className="ide-editor-host">
        {selected ? (
          <>
            <div className="review-actions">
              <Text weight="semibold">{selected}</Text>
              {selectedChange?.staged
                ? <Button label="Unstage file" variant="secondary" onClick={() => void act(selected, "unstage")} />
                : <Button label="Stage file" variant="secondary" onClick={() => void act(selected, "stage")} />}
              <Button label="Discard changes" variant="secondary" onClick={() => void act(selected, "discard")} />
            </div>
            {selectedHunks.length > 0 ? (
              <div className="review-hunks">
                <Text type="supporting">Stage or discard one whole hunk at a time:</Text>
                {selectedHunks.map((hunk) => (
                  <div key={hunk.index} className="review-hunk">
                    <span className="review-hunk-head">Hunk {hunk.index + 1} · <span className="count-add">+{hunk.adds}</span> <span className="count-del">-{hunk.dels}</span> · {hunk.header}</span>
                    <Button label="Stage hunk" variant="secondary" onClick={() => void hunkAct(selected, hunk.index, "stage-hunk")} />
                    <Button label="Discard hunk" variant="secondary" onClick={() => void hunkAct(selected, hunk.index, "discard-hunk")} />
                  </div>
                ))}
              </div>
            ) : null}
            <div className="diff-scroll">
              {current ? current.lines.map((line, i) => (
                <div key={i} className={`diff-line diff-${line.kind}`}>{line.text || " "}</div>
              )) : <Text type="supporting">Loading diff…</Text>}
            </div>
          </>
        ) : (
          <div className="ide-empty">
            <EmptyState
              title="Working tree clean"
              description="There are no changes to review in this project."
              actions={<Button label="Open Workspace" variant="secondary" onClick={() => setSection("workspace")} />}
            />
          </div>
        )}
      </div>
      </div>
    </div>
  )
}
