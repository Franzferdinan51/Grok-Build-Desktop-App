/**
 * ReviewPanel.tsx — Phase 3 item 3: Diff Review.
 * Per-file list from the existing `workspace:git-changes` IPC, unified
 * diff rendered from `workspace:git-diff` via the hand parser in
 * diff-parse.ts (red/green lines, +/- counts per file once loaded).
 *
 * Accept/reject semantics — honest scope: there is NO per-hunk staging
 * in this panel. The safe apply path that exists today is per-file git
 * staging through the existing `workspace:git-action` IPC:
 *   Stage   = accept the whole file's changes into the git index.
 *   Unstage = remove the whole file from the index (working tree kept).
 *   Discard = drop the file's working-tree changes (main refuses
 *             untracked files; a confirm guards it here too).
 * Per-hunk accept/reject is listed as remaining in MODERNIZATION.md.
 */
import { useCallback, useEffect, useState } from "react"
import { Text } from "@astryxdesign/core/Text"
import { Heading } from "@astryxdesign/core/Heading"
import { Button } from "@astryxdesign/core/Button"
import { RefreshCw } from "lucide-react"
import { parseUnifiedDiff, type ParsedDiff } from "./diff-parse"
import { gitBadge } from "./file-tree"
import { notify } from "./store"
import { useWorkspaceRoot, WORKSPACE_CHANGED_EVENT } from "./WorkspacePanel"

type Change = { status: string; path: string; staged?: boolean }

export function ReviewPanel() {
  const root = useWorkspaceRoot()
  const [changes, setChanges] = useState<Change[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [diffs, setDiffs] = useState<Record<string, ParsedDiff>>({})
  const [seq, setSeq] = useState(0)

  const refresh = useCallback(async () => {
    if (!root) return
    try {
      const list = await window.api.workspace.gitChanges(root)
      setChanges(list)
      setDiffs({})
      setSelected((prev) => (prev && list.some((c) => c.path === prev) ? prev : list[0]?.path ?? null))
    } catch (e) {
      notify({ kind: "error", title: "Git status failed", body: e instanceof Error ? e.message : String(e) })
    }
  }, [root])

  useEffect(() => { void refresh() }, [refresh, seq])
  useEffect(() => {
    const onChanged = () => setSeq((n) => n + 1)
    window.addEventListener(WORKSPACE_CHANGED_EVENT, onChanged)
    return () => window.removeEventListener(WORKSPACE_CHANGED_EVENT, onChanged)
  }, [])

  useEffect(() => {
    if (!root || !selected || diffs[selected]) return
    let live = true
    window.api.workspace.gitDiff(root, selected).then((d) => { if (live) setDiffs((prev) => ({ ...prev, [selected]: parseUnifiedDiff(d) })) }).catch(() => {})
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

  if (!root) return <div className="ide-empty"><Text type="supporting">No project open — add a project first.</Text></div>
  const current = selected ? diffs[selected] : undefined
  const selectedChange = changes.find((c) => c.path === selected)

  return (
    <div className="review-grid">
      <div className="review-list">
        <div className="ide-tree-head">
          <Heading level={3}>Changed files ({changes.length})</Heading>
          <button className="icon-btn" title="Refresh" aria-label="Refresh review" onClick={() => void refresh()}><RefreshCw size={14} /></button>
        </div>
        <Text type="supporting">Stage = accept a file into the git index. Unstage = take it back out (edits stay on disk). No per-hunk staging yet — see MODERNIZATION.md.</Text>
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
                : <Button label="Stage file (accept into index)" variant="secondary" onClick={() => void act(selected, "stage")} />}
              <Button label="Discard changes" variant="secondary" onClick={() => void act(selected, "discard")} />
            </div>
            <div className="diff-scroll">
              {current ? current.lines.map((line, i) => (
                <div key={i} className={`diff-line diff-${line.kind}`}>{line.text || " "}</div>
              )) : <Text type="supporting">Loading diff…</Text>}
            </div>
          </>
        ) : <div className="ide-empty"><Text type="supporting">No changes to review.</Text></div>}
      </div>
    </div>
  )
}
