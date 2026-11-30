/**
 * EditorTabs.tsx — editor host for the Workspace panel.
 * Item 1 state: opens a file read-only so the tree has a real target.
 * Item 2 replaces the body with CodeMirror 6 tabbed editing.
 */
import { useEffect, useState } from "react"
import { Text } from "@astryxdesign/core/Text"

export function EditorTabs({ root, activePath }: { root: string; activePath: string | null; onActivate: (path: string | null) => void }) {
  const [content, setContent] = useState<string | null>(null)
  useEffect(() => {
    if (!activePath) { setContent(null); return }
    let live = true
    window.api.workspace.read(root, activePath).then((c) => { if (live) setContent(c) }).catch(() => { if (live) setContent("") })
    return () => { live = false }
  }, [root, activePath])
  if (!activePath) return <div className="ide-empty"><Text type="supporting">Select a file in the tree to open it.</Text></div>
  return (
    <div className="ide-editor-plain">
      <div className="ide-breadcrumb">{activePath.split("/").join(" / ")}</div>
      <pre className="ide-plain-pre">{content ?? "Loading…"}</pre>
    </div>
  )
}
