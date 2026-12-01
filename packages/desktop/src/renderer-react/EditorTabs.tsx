/**
 * EditorTabs.tsx — Phase 3 item 2: CodeMirror 6 tabbed editing.
 * Tabs hold their document in refs (no re-render per keystroke); a dirty
 * flag flips state only when it changes. Cmd/Ctrl+S saves through the
 * existing `workspace:write` IPC (workspace-confined in main). Breadcrumb
 * shows the active file's path. Theme follows the shell's Astryx mode:
 * oneDark in dark mode, CodeMirror's light default otherwise. Language
 * support is a small explicit set (editor-lang.ts); other files edit as
 * plain text. The Solid renderer's editor is untouched.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { Text } from "@astryxdesign/core/Text"
import { X } from "lucide-react"
import { EditorState, type Extension } from "@codemirror/state"
import { EditorView, keymap } from "@codemirror/view"
import { basicSetup } from "codemirror"
import { javascript } from "@codemirror/lang-javascript"
import { json } from "@codemirror/lang-json"
import { markdown } from "@codemirror/lang-markdown"
import { css } from "@codemirror/lang-css"
import { html } from "@codemirror/lang-html"
import { python } from "@codemirror/lang-python"
import { rust } from "@codemirror/lang-rust"
import { oneDark } from "@codemirror/theme-one-dark"
import { langIdFor } from "./editor-lang"
import { notify, useShell } from "./store"

function languageExtension(path: string): Extension | null {
  switch (langIdFor(path)) {
    case "typescript": return javascript({ typescript: true, jsx: true })
    case "javascript": return javascript({ jsx: true })
    case "json": return json()
    case "markdown": return markdown()
    case "css": return css()
    case "html": return html()
    case "python": return python()
    case "rust": return rust()
    default: return null
  }
}

function CodeEditor({ path, initial, dark, onDoc, onSave }: {
  path: string
  initial: string
  dark: boolean
  onDoc: (path: string, doc: string) => void
  onSave: (path: string) => void
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const callbacks = useRef({ onDoc, onSave })
  callbacks.current = { onDoc, onSave }
  useEffect(() => {
    if (!hostRef.current) return
    const lang = languageExtension(path)
    const saveKey = keymap.of([{
      key: "Mod-s",
      run: () => { callbacks.current.onSave(path); return true },
    }])
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: initial,
        extensions: [
          basicSetup,
          saveKey,
          ...(lang ? [lang] : []),
          ...(dark ? [oneDark] : []),
          EditorView.updateListener.of((u) => { if (u.docChanged) callbacks.current.onDoc(path, u.state.doc.toString()) }),
          EditorView.theme({ "&": { fontSize: "13px" } }),
        ],
      }),
    })
    return () => view.destroy()
    // initial doc is the tab's content at mount; switching tabs remounts by key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, dark])
  return <div className="cm-host" ref={hostRef} />
}

type Tab = { path: string }

export function EditorTabs({ root, activePath, onActivate }: { root: string; activePath: string | null; onActivate: (path: string | null) => void }) {
  const [tabs, setTabs] = useState<Tab[]>([])
  const [loaded, setLoaded] = useState<Record<string, string>>({})
  const docsRef = useRef<Record<string, string>>({})
  const savedRef = useRef<Record<string, string>>({})
  const [dirty, setDirty] = useState<Record<string, boolean>>({})
  const themeMode = useShell((s) => s.themeMode)
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const fn = () => setSystemDark(mq.matches)
    mq.addEventListener("change", fn)
    return () => mq.removeEventListener("change", fn)
  }, [])
  const dark = themeMode === "dark" || (themeMode === "system" && systemDark)

  // Open (or focus) a tab whenever the tree selection changes.
  useEffect(() => {
    if (!activePath) return
    if (docsRef.current[activePath] !== undefined) return
    let live = true
    window.api.workspace.read(root, activePath).then((content) => {
      if (!live) return
      docsRef.current[activePath] = content
      savedRef.current[activePath] = content
      setTabs((prev) => (prev.some((t) => t.path === activePath) ? prev : [...prev, { path: activePath }]))
      setLoaded((prev) => ({ ...prev, [activePath]: content }))
    }).catch((e) => notify({ kind: "error", title: "Open failed", body: e instanceof Error ? e.message : String(e) }))
    return () => { live = false }
  }, [root, activePath])

  const onDoc = useCallback((path: string, doc: string) => {
    docsRef.current[path] = doc
    const isDirty = savedRef.current[path] !== doc
    setDirty((prev) => (prev[path] === isDirty ? prev : { ...prev, [path]: isDirty }))
  }, [])

  const save = useCallback(async (path: string) => {
    const doc = docsRef.current[path]
    if (doc === undefined) return
    try {
      await window.api.workspace.write(root, path, doc)
      savedRef.current[path] = doc
      setDirty((prev) => ({ ...prev, [path]: false }))
      notify({ kind: "success", title: "Saved", body: path })
    } catch (e) {
      notify({ kind: "error", title: "Save failed", body: e instanceof Error ? e.message : String(e) })
    }
  }, [root])

  const close = useCallback((path: string) => {
    if (dirty[path] && !window.confirm(`${path} has unsaved changes. Close anyway?`)) return
    delete docsRef.current[path]
    delete savedRef.current[path]
    setTabs((prev) => {
      const next = prev.filter((t) => t.path !== path)
      if (activePath === path) onActivate(next.length ? next[next.length - 1]!.path : null)
      return next
    })
  }, [dirty, activePath, onActivate])

  if (tabs.length === 0) return <div className="ide-empty"><Text type="supporting">Select a file in the tree to open it. You are working in {root.split("/").filter(Boolean).pop() ?? root}.</Text></div>

  return (
    <>
      <div className="ide-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.path} role="tab" aria-selected={activePath === t.path}
            className={`ide-tab${activePath === t.path ? " ide-tab-active" : ""}`}
            onClick={() => onActivate(t.path)} title={t.path}>
            <span>{t.path.split("/").pop()}</span>
            {dirty[t.path] ? <span className="dirty-dot" title="Unsaved changes" /> : null}
            <span className="ide-tab-close" role="button" aria-label={`Close ${t.path}`}
              onClick={(e) => { e.stopPropagation(); close(t.path) }}><X size={12} /></span>
          </button>
        ))}
      </div>
      {activePath ? <div className="ide-breadcrumb">{activePath.split("/").join(" / ")}</div> : null}
      {activePath && loaded[activePath] !== undefined ? (
        <CodeEditor key={`${activePath}:${dark ? "dark" : "light"}`} path={activePath} initial={loaded[activePath]!} dark={dark} onDoc={onDoc} onSave={(p) => void save(p)} />
      ) : <div className="ide-empty"><Text type="supporting">Loading…</Text></div>}
    </>
  )
}
