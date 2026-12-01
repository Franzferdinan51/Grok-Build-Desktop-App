/**
 * rich-content — pure helpers for the transcript's rich markdown pipeline
 * (Phase 8: shiki + KaTeX + Mermaid).
 *
 * No DOM, no heavy imports: everything here is string logic so it can be
 * unit-tested under `node --test` and so the AgentsWindow component can
 * decide — cheaply, synchronously — whether a message needs the lazy
 * rich renderer at all. Messages without code fences or math never pay
 * for shiki/katex/mermaid.
 */

export type Segment =
  | { type: "markdown"; text: string }
  | { type: "code"; lang: string; code: string }

export type MathSegment =
  | { type: "markdown"; text: string }
  | { type: "math"; tex: string; display: boolean }

const FENCE_OPEN = /^([`~]{3,})[ \t]*([^`~\n]*)$/

/**
 * Split markdown into prose and fenced-code segments. The fence info
 * string's first word is the language (` ```ts title=x ` → "ts").
 * An unclosed fence swallows the rest of the input as code (matching
 * marked's behaviour closely enough for rendering decisions).
 */
export function splitByFences(source: string): Segment[] {
  const lines = source.split("\n")
  const segments: Segment[] = []
  let prose: string[] = []
  let i = 0
  const flushProse = () => {
    if (prose.length) segments.push({ type: "markdown", text: prose.join("\n") })
    prose = []
  }
  while (i < lines.length) {
    const open = FENCE_OPEN.exec(lines[i])
    if (!open) {
      prose.push(lines[i])
      i++
      continue
    }
    const fence = open[1]
    const marker = fence[0]
    const lang = (open[2].trim().split(/\s+/)[0] ?? "").toLowerCase()
    const body: string[] = []
    i++
    let closed = false
    while (i < lines.length) {
      const line = lines[i]
      const close = /^([`~]{3,})[ \t]*$/.exec(line)
      if (close && close[1][0] === marker && close[1].length >= fence.length) {
        closed = true
        i++
        break
      }
      body.push(line)
      i++
    }
    void closed
    flushProse()
    segments.push({ type: "code", lang, code: body.join("\n") })
  }
  flushProse()
  return segments
}

/** Remove fenced blocks and inline code spans so $ detection ignores code. */
function stripCode(text: string): string {
  return splitByFences(text)
    .filter((s) => s.type === "markdown")
    .map((s) => (s as { text: string }).text)
    .join("\n")
    .replace(/(`+)(?:(?!\1)[\s\S])*?\1/g, " ")
}

/**
 * Inline-math heuristic. `$5 and $10` (prices) must NOT count as math:
 * the content may not start/end with whitespace and must contain at
 * least one math-ish character (^ _ \ { } = + - * / < >) or a backslash
 * command. Block math $$...$$ always counts.
 */
const INLINE_MATH = /(?<!\\)\$([^$\n]+?)(?<!\\)\$/
const MATHISH = /[\^_\\{}=+<>*/-]/
const BLOCK_MATH = /(?<!\\)\$\$[\s\S]+?(?<!\\)\$\$/

export function isInlineMathContent(content: string): boolean {
  if (!content || content.trim() !== content) return false
  if (content.includes("\n")) return false
  return MATHISH.test(content)
}

export function containsMath(source: string): boolean {
  const prose = stripCode(source)
  if (BLOCK_MATH.test(prose)) return true
  const m = INLINE_MATH.exec(prose)
  return m ? isInlineMathContent(m[1]) : false
}

export function containsCode(source: string): boolean {
  return splitByFences(source).some((s) => s.type === "code")
}

export function containsMermaid(source: string): boolean {
  return splitByFences(source).some((s) => s.type === "code" && s.lang === "mermaid")
}

/** True when the lazy rich renderer is worth loading for this message. */
export function needsRichRendering(source: string): boolean {
  return containsCode(source) || containsMath(source)
}

/**
 * Split a prose segment into markdown and math parts. Inline code spans
 * are passed through untouched (their $ signs are literal). Block math
 * may span lines; inline math may not.
 */
export function extractMath(text: string): MathSegment[] {
  const out: MathSegment[] = []
  let buf = ""
  let i = 0
  const flush = () => {
    if (buf) out.push({ type: "markdown", text: buf })
    buf = ""
  }
  while (i < text.length) {
    const ch = text[i]
    // Inline code span: copy verbatim through the matching backtick run.
    if (ch === "`") {
      const run = /^`+/.exec(text.slice(i))![0]
      const end = text.indexOf(run, i + run.length)
      if (end === -1) {
        buf += text.slice(i)
        i = text.length
      } else {
        buf += text.slice(i, end + run.length)
        i = end + run.length
      }
      continue
    }
    if (ch === "$" && text[i - 1] !== "\\") {
      const display = text[i + 1] === "$"
      const closer = display ? "$$" : "$"
      const start = i + closer.length
      const end = text.indexOf(closer, start)
      if (end !== -1) {
        const tex = text.slice(start, end)
        const ok = display ? tex.trim().length > 0 : isInlineMathContent(tex)
        if (ok) {
          flush()
          out.push({ type: "math", tex, display })
          i = end + closer.length
          continue
        }
      }
    }
    buf += ch
    i++
  }
  flush()
  return out
}

/**
 * Curated fence-language → shiki language map. Anything absent (or a
 * failed load) falls back to a plain <pre> in the renderer. Aliases
 * cover the info strings models actually emit.
 */
export const SHIKI_LANGS: Record<string, string> = {
  ts: "typescript",
  typescript: "typescript",
  tsx: "tsx",
  js: "javascript",
  javascript: "javascript",
  jsx: "jsx",
  mjs: "javascript",
  cjs: "javascript",
  json: "json",
  jsonc: "jsonc",
  py: "python",
  python: "python",
  rs: "rust",
  rust: "rust",
  go: "go",
  golang: "go",
  sh: "bash",
  shell: "bash",
  bash: "bash",
  zsh: "bash",
  css: "css",
  scss: "scss",
  html: "html",
  xml: "xml",
  md: "markdown",
  markdown: "markdown",
  yml: "yaml",
  yaml: "yaml",
  toml: "toml",
  sql: "sql",
  c: "c",
  cpp: "cpp",
  "c++": "cpp",
  cs: "csharp",
  csharp: "csharp",
  java: "java",
  rb: "ruby",
  ruby: "ruby",
  php: "php",
  swift: "swift",
  kt: "kotlin",
  kotlin: "kotlin",
  lua: "lua",
  diff: "diff",
  dockerfile: "dockerfile",
  ini: "ini",
}

/** Resolve a fence info string to a shiki language id, or null → plain. */
export function shikiLangFor(info: string): string | null {
  const key = (info ?? "").trim().toLowerCase().split(/\s+/)[0]
  return SHIKI_LANGS[key] ?? null
}

/** Minimal HTML escaping for fallback <pre> rendering. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

/**
 * DOMPurify options for the rich-rendered transcript HTML.
 *
 * The `svg` profile is what carries Mermaid's native SVG <text>
 * labels through sanitization — since the round-2 fix (see
 * mermaidConfigFor below) flowchart labels are SVG text, not HTML,
 * so they survive as ordinary SVG content.
 *
 * `foreignObject` stays allow-listed for the diagram types that
 * still emit it (e.g. sequence diagrams): DOMPurify's SVG profile
 * does not include the tag, and without the entry those elements
 * vanish entirely instead of degrading. DOMPurify still sanitizes
 * any HTML nested inside, so scripts/handlers in label text stay
 * stripped.
 */
export const RICH_SANITIZE_OPTIONS = {
  USE_PROFILES: { html: true, svg: true, svgFilters: true, mathMl: true },
  ADD_TAGS: ["foreignObject"],
}

/**
 * The Mermaid initialize() config used for every transcript diagram.
 *
 * `htmlLabels: false` MUST sit at the ROOT of the config. Mermaid 12
 * deprecated the diagram-scoped `flowchart.htmlLabels` key, and in
 * the pinned 12.4.0 build the scoped key alone no longer takes
 * effect (verified empirically in Chromium: scoped-only produced 3
 * <foreignObject> labels and zero <text> elements; the root key
 * produced zero <foreignObject> and one <text> per label).
 *
 * Root-level `htmlLabels: false` makes Mermaid render node/edge
 * labels as native SVG <text> instead of HTML inside
 * <foreignObject>. That distinction is the whole ballgame for the
 * transcript: DOMPurify strips the HTML nested inside a
 * <foreignObject> in a real browser DOM, so HTML labels arrived as
 * empty boxes (the round-1 defect — PR #41 allow-listed the wrapper
 * tag, but the label content inside it was still removed). SVG
 * <text> is ordinary SVG content and survives sanitization intact.
 *
 * The deprecated scoped key is kept alongside: one flowchart shape
 * path still reads `flowchart.htmlLabels` directly for label
 * positioning, and it must agree with the root value.
 */
export type MermaidRenderConfig = {
  startOnLoad: false
  securityLevel: "strict"
  theme: "dark" | "default"
  htmlLabels: boolean
  flowchart: { htmlLabels: boolean }
}

export function mermaidConfigFor(dark: boolean): MermaidRenderConfig {
  return {
    startOnLoad: false,
    securityLevel: "strict",
    theme: dark ? "dark" : "default",
    htmlLabels: false,
    flowchart: { htmlLabels: false },
  }
}
