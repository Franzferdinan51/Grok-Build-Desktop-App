/**
 * file-tree.ts — pure helpers for the Phase 3 workspace file tree.
 * Builds a nested tree from the flat `workspace:tree` IPC entries and maps
 * file extensions to icon kinds. No DOM, no IPC — unit-tested.
 */
export type TreeEntry = { path: string; name: string; type: "file" | "dir"; size?: number }
export type TreeNode = {
  path: string
  name: string
  type: "file" | "dir"
  size?: number
  children: TreeNode[]
}

/** Build nested nodes from flat entries (parents may arrive before or after children). */
export function buildTree(entries: TreeEntry[]): TreeNode[] {
  const byPath = new Map<string, TreeNode>()
  const roots: TreeNode[] = []
  const sorted = [...entries].sort((a, b) => a.path.localeCompare(b.path))
  for (const e of sorted) {
    byPath.set(e.path, { path: e.path, name: e.name, type: e.type, size: e.size, children: [] })
  }
  for (const e of sorted) {
    const node = byPath.get(e.path)!
    const slash = e.path.lastIndexOf("/")
    const parent = slash >= 0 ? byPath.get(e.path.slice(0, slash)) : undefined
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1))
    nodes.forEach((n) => sortNodes(n.children))
  }
  sortNodes(roots)
  return roots
}

export type IconKind = "ts" | "js" | "json" | "md" | "css" | "html" | "py" | "rs" | "image" | "config" | "file"
export function iconKindFor(name: string): IconKind {
  const lower = name.toLowerCase()
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return "ts"
  if (lower.endsWith(".js") || lower.endsWith(".jsx") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) return "js"
  if (lower.endsWith(".json") || lower.endsWith(".jsonl")) return "json"
  if (lower.endsWith(".md") || lower.endsWith(".mdx")) return "md"
  if (lower.endsWith(".css") || lower.endsWith(".scss")) return "css"
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "html"
  if (lower.endsWith(".py")) return "py"
  if (lower.endsWith(".rs") || lower.endsWith(".toml")) return "rs"
  if (/\.(png|jpe?g|gif|svg|webp|ico)$/.test(lower)) return "image"
  if (/\.(ya?ml|toml|ini|env|lock)$/.test(lower) || lower.startsWith(".")) return "config"
  return "file"
}

/** One-letter git decoration for a path from `git status --porcelain` codes. */
export function gitBadge(status: string | undefined): string | null {
  if (!status) return null
  if (status.includes("?")) return "U" // untracked
  if (status.includes("A")) return "A"
  if (status.includes("D")) return "D"
  if (status.includes("R")) return "R"
  if (status.includes("M")) return "M"
  return status.trim().charAt(0) || null
}
