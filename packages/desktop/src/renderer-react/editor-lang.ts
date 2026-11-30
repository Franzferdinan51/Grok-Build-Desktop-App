/** editor-lang.ts — pure extension → CodeMirror language id mapping (tested). */
export type LangId = "typescript" | "javascript" | "json" | "markdown" | "css" | "html" | "python" | "rust" | "plain"
export function langIdFor(path: string): LangId {
  const lower = path.toLowerCase()
  if (/\.(ts|tsx|mts|cts)$/.test(lower)) return "typescript"
  if (/\.(js|jsx|mjs|cjs)$/.test(lower)) return "javascript"
  if (/\.(json|jsonl)$/.test(lower)) return "json"
  if (/\.(md|mdx)$/.test(lower)) return "markdown"
  if (/\.(css|scss)$/.test(lower)) return "css"
  if (/\.(html|htm)$/.test(lower)) return "html"
  if (/\.py$/.test(lower)) return "python"
  if (/\.rs$/.test(lower)) return "rust"
  return "plain"
}
