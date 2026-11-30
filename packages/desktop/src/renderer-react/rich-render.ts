/**
 * rich-render — the lazy half of the Phase 8 transcript pipeline.
 *
 * This module is ONLY reachable through a dynamic import() from
 * AgentsWindow's Markdown component, and only for messages that contain
 * code fences or math (see rich-content.needsRichRendering). shiki,
 * katex and mermaid therefore land in async chunks and never inflate
 * the initial bundle.
 *
 * Output is UNSANITIZED HTML — the caller runs it through DOMPurify
 * (html + svg + mathMl profiles) before injecting, exactly like the
 * plain marked path.
 */
import { marked } from "marked"
import { createHighlighterCore, type HighlighterCore } from "shiki/core"
import { createJavaScriptRegexEngine } from "shiki/engine/javascript"
import katex from "katex"
import "katex/dist/katex.min.css"
import {
  escapeHtml,
  extractMath,
  shikiLangFor,
  splitByFences,
} from "./rich-content"

export type RichRenderOptions = { dark: boolean }

let highlighterPromise: Promise<HighlighterCore> | null = null
const loadedLangs = new Set<string>()

/**
 * Explicit per-language dynamic imports for exactly the curated set in
 * rich-content.SHIKI_LANGS. Each language is its own async chunk, loaded
 * the first time a fence uses it; no other shiki language ships.
 */
const LANG_LOADERS: Record<string, () => Promise<{ default: unknown }>> = {
  typescript: () => import("@shikijs/langs/typescript"),
  tsx: () => import("@shikijs/langs/tsx"),
  javascript: () => import("@shikijs/langs/javascript"),
  jsx: () => import("@shikijs/langs/jsx"),
  json: () => import("@shikijs/langs/json"),
  jsonc: () => import("@shikijs/langs/jsonc"),
  python: () => import("@shikijs/langs/python"),
  rust: () => import("@shikijs/langs/rust"),
  go: () => import("@shikijs/langs/go"),
  bash: () => import("@shikijs/langs/bash"),
  css: () => import("@shikijs/langs/css"),
  scss: () => import("@shikijs/langs/scss"),
  html: () => import("@shikijs/langs/html"),
  xml: () => import("@shikijs/langs/xml"),
  markdown: () => import("@shikijs/langs/markdown"),
  yaml: () => import("@shikijs/langs/yaml"),
  toml: () => import("@shikijs/langs/toml"),
  sql: () => import("@shikijs/langs/sql"),
  c: () => import("@shikijs/langs/c"),
  cpp: () => import("@shikijs/langs/cpp"),
  csharp: () => import("@shikijs/langs/csharp"),
  java: () => import("@shikijs/langs/java"),
  ruby: () => import("@shikijs/langs/ruby"),
  php: () => import("@shikijs/langs/php"),
  swift: () => import("@shikijs/langs/swift"),
  kotlin: () => import("@shikijs/langs/kotlin"),
  lua: () => import("@shikijs/langs/lua"),
  diff: () => import("@shikijs/langs/diff"),
  dockerfile: () => import("@shikijs/langs/dockerfile"),
  ini: () => import("@shikijs/langs/ini"),
}

function getHighlighter(): Promise<HighlighterCore> {
  if (!highlighterPromise) {
    highlighterPromise = (async () => {
      const [dark, light] = await Promise.all([
        import("@shikijs/themes/github-dark"),
        import("@shikijs/themes/github-light"),
      ])
      return createHighlighterCore({
        themes: [dark.default, light.default],
        langs: [],
        engine: createJavaScriptRegexEngine(),
      })
    })()
  }
  return highlighterPromise
}

async function highlight(code: string, info: string, dark: boolean): Promise<string> {
  const lang = shikiLangFor(info)
  const loader = lang ? LANG_LOADERS[lang] : undefined
  if (!lang || !loader) return plainPre(code, info)
  try {
    const hl = await getHighlighter()
    if (!loadedLangs.has(lang)) {
      const mod = await loader()
      await hl.loadLanguage(mod.default as never)
      loadedLangs.add(lang)
    }
    return hl.codeToHtml(code, { lang, theme: dark ? "github-dark" : "github-light" })
  } catch {
    return plainPre(code, info)
  }
}

function plainPre(code: string, info: string): string {
  const cls = info ? ` class="language-${escapeHtml(info.trim().split(/\s+/)[0])}"` : ""
  return `<pre><code${cls}>${escapeHtml(code)}</code></pre>`
}

let mermaidModule: Promise<typeof import("mermaid")["default"]> | null = null
let mermaidSeq = 0

function loadMermaid() {
  if (!mermaidModule) {
    mermaidModule = import("mermaid").then((m) => m.default)
  }
  return mermaidModule
}

async function renderMermaid(code: string, dark: boolean): Promise<string> {
  try {
    const mermaid = await loadMermaid()
    // Re-initialize per render so a light/dark toggle is honoured.
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: dark ? "dark" : "default",
      flowchart: { htmlLabels: false },
    })
    const id = `mmd-${Date.now().toString(36)}-${mermaidSeq++}`
    const { svg } = await mermaid.render(id, code)
    return `<div class="mermaid-diagram">${svg}</div>`
  } catch {
    return (
      `<div class="rich-diagram-error">Mermaid diagram failed to render — showing source.</div>` +
      plainPre(code, "mermaid")
    )
  }
}

const MATH_TOKEN = (n: number) => `%%KATEX_${n}%%`

function renderMarkdownSegment(text: string): string {
  const parts = extractMath(text)
  if (!parts.some((p) => p.type === "math")) {
    return marked.parse(text, { async: false }) as string
  }
  const rendered: string[] = []
  let merged = ""
  for (const part of parts) {
    if (part.type === "markdown") {
      merged += part.text
    } else {
      const token = MATH_TOKEN(rendered.length)
      try {
        rendered.push(
          katex.renderToString(part.tex, {
            displayMode: part.display,
            throwOnError: true,
            strict: false,
          }),
        )
      } catch {
        // Bad TeX: fall back to the literal source text.
        rendered.push(escapeHtml(part.display ? `$$${part.tex}$$` : `$${part.tex}$`))
      }
      // Block math gets its own paragraph so marked doesn't nest the
      // display span inside surrounding prose markup.
      merged += part.display ? `\n\n${token}\n\n` : token
    }
  }
  let html = marked.parse(merged, { async: false }) as string
  rendered.forEach((r, i) => {
    html = html.split(MATH_TOKEN(i)).join(r)
  })
  return html
}

/** Render one transcript message to (unsanitized) rich HTML. */
export async function renderRichMarkdown(source: string, opts: RichRenderOptions): Promise<string> {
  const segments = splitByFences(source)
  const out: string[] = []
  for (const seg of segments) {
    if (seg.type === "markdown") {
      if (seg.text.trim()) out.push(renderMarkdownSegment(seg.text))
    } else if (seg.lang === "mermaid") {
      out.push(await renderMermaid(seg.code, opts.dark))
    } else {
      out.push(await highlight(seg.code, seg.lang, opts.dark))
    }
  }
  return out.join("\n")
}
