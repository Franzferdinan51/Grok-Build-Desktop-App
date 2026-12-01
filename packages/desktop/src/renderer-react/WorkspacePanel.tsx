/**
 * WorkspacePanel.tsx — Phase 3 IDE: file tree (item 1) + editor host.
 * Tree data comes from the `workspace:tree` IPC (workspace-confined,
 * symlink-safe, ignore-pruned in main). Git decorations come from the
 * existing `workspace:git-changes` IPC. Clicking a file opens it in the
 * editor area (EditorTabs, item 2).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Text } from "@astryxdesign/core/Text"
import { Heading } from "@astryxdesign/core/Heading"
import { ChevronDown, ChevronRight, File, FileCode, FileJson, FileText, Folder, FolderOpen, Image as ImageIcon, RefreshCw } from "lucide-react"
import { buildTree, gitBadge, iconKindFor, type TreeNode } from "./file-tree"
import { notify, useShell } from "./store"
import { activeWorkspaceProject } from "./project-select"
import { Button } from "@astryxdesign/core/Button"
import { PanelHeader } from "./PanelHeader"
import { EditorTabs } from "./EditorTabs"

const ICONS: Record<string, typeof File> = {
  ts: FileCode, js: FileCode, py: FileCode, rs: FileCode, html: FileCode, css: FileCode,
  json: FileJson, md: FileText, image: ImageIcon, config: FileText, file: File,
}
const ICON_COLORS: Record<string, string> = {
  ts: "#3178c6", js: "#e8d44d", json: "#cbcb41", md: "#519aba", css: "#563d7c",
  html: "#e34c26", py: "#3572A5", rs: "#dea584", image: "#a074c4", config: "#6d8086", file: "inherit",
}

function TreeRow({ node, depth, expanded, toggle, git, active, onOpen }: {
  node: TreeNode
  depth: number
  expanded: Set<string>
  toggle: (path: string) => void
  git: Map<string, string>
  active: string | null
  onOpen: (path: string) => void
}) {
  const isDir = node.type === "dir"
  const open = expanded.has(node.path)
  const badge = gitBadge(git.get(node.path))
  const kind = iconKindFor(node.name)
  const Icon = isDir ? (open ? FolderOpen : Folder) : ICONS[kind]!
  return (
    <>
      <button
        className={`tree-row${!isDir && active === node.path ? " tree-row-active" : ""}`}
        style={{ paddingLeft: 6 + depth * 14 }}
        onClick={() => (isDir ? toggle(node.path) : onOpen(node.path))}
        title={node.path}
      >
        {isDir ? (open ? <ChevronDown size={13} /> : <ChevronRight size={13} />) : <span className="tree-chevron-spacer" />}
        <Icon size={14} color={isDir ? "#dcb67a" : ICON_COLORS[kind]} />
        <span className={`tree-name${badge ? " tree-name-changed" : ""}`}>{node.name}</span>
        {badge ? <span className={`git-badge git-badge-${badge}`}>{badge}</span> : null}
      </button>
      {isDir && open ? node.children.map((child) => (
        <TreeRow key={child.path} node={child} depth={depth + 1} expanded={expanded} toggle={toggle} git={git} active={active} onOpen={onOpen} />
      )) : null}
    </>
  )
}

export function useWorkspaceRoot(): string {
  const projects = useShell((s) => s.projects)
  const activeProjectId = useShell((s) => s.activeProjectId)
  return activeWorkspaceProject(projects, activeProjectId)?.path ?? ""
}

export function WorkspacePanel() {
  const root = useWorkspaceRoot()
  const projects = useShell((st) => st.projects)
  const activeProjectId = useShell((st) => st.activeProjectId)
  const project = activeWorkspaceProject(projects, activeProjectId)
  const [entries, setEntries] = useState<Awaited<ReturnType<typeof window.api.workspace.tree>>>([])
  const [loadedRoot, setLoadedRoot] = useState<string | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [git, setGit] = useState<Map<string, string>>(new Map())
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [activeFile, setActiveFile] = useState<string | null>(null)
  const [refreshSeq, setRefreshSeq] = useState(0)
  const rootRef = useRef(root)
  rootRef.current = root

  const refresh = useCallback(async () => {
    const ws = rootRef.current
    if (!ws) return
    try {
      const [tree, changes] = await Promise.all([window.api.workspace.tree(ws), window.api.workspace.gitChanges(ws)])
      if (rootRef.current !== ws) return
      setEntries(tree)
      setGit(new Map(changes.map((c) => [c.path, c.status])))
      setLoadFailed(false)
      setLoadedRoot(ws)
    } catch (e) {
      if (rootRef.current === ws) {
        setLoadFailed(true)
        setLoadedRoot(ws)
      }
      notify({ kind: "error", title: "Workspace load failed", body: e instanceof Error ? e.message : String(e) })
    }
  }, [])

  useEffect(() => {
    setEntries([])
    setGit(new Map())
    setActiveFile(null)
    setLoadFailed(false)
  }, [root])
  useEffect(() => { if (root) void refresh() }, [root, refresh, refreshSeq])
  useEffect(() => {
    if (!root) return
    void window.api.workspace.watch(root).catch(() => {})
    const off = window.api.workspace.onChanged(() => setRefreshSeq((n) => n + 1))
    return off
  }, [root])

  const tree = useMemo(() => buildTree(entries), [entries])
  const toggle = useCallback((path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path); else next.add(path)
      return next
    })
  }, [])

  if (!root) return <div className="ide-empty"><Text type="supporting">No project open — add a project first.</Text></div>

  return (
    <div className="ide-shell">
      <div className="ide-header">
        <PanelHeader
          title={project?.name ?? "Workspace"}
          description={root}
          actions={<Button label="Refresh" icon={<RefreshCw size={14} />} onClick={() => void refresh()} />}
        />
      </div>
      <div className="ide-grid">
      <div className="ide-tree">
        <div className="ide-tree-head">
          <Heading level={3}>Files</Heading>
        </div>
        <div className="ide-tree-scroll">
          {loadedRoot !== root ? (
            <Text type="supporting">Loading files…</Text>
          ) : tree.length === 0 && loadFailed ? (
            <Text type="supporting">Couldn’t load this workspace (the folder may have been moved or deleted).</Text>
          ) : tree.length === 0 ? <Text type="supporting">No files found in this workspace (the folder may have been moved or deleted).</Text> : tree.map((node) => (
            <TreeRow key={node.path} node={node} depth={0} expanded={expanded} toggle={toggle} git={git} active={activeFile} onOpen={setActiveFile} />
          ))}
        </div>
      </div>
      <div className="ide-editor-host">
        <EditorTabs root={root} activePath={activeFile} onActivate={setActiveFile} />
      </div>
      </div>
    </div>
  )
}
