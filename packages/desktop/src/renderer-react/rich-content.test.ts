import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import DOMPurify from "dompurify"
import { parseHTML } from "linkedom"
import {
  containsCode,
  containsMath,
  containsMermaid,
  escapeHtml,
  extractMath,
  isInlineMathContent,
  mermaidConfigFor,
  needsRichRendering,
  RICH_SANITIZE_OPTIONS,
  shikiLangFor,
  splitByFences,
} from "./rich-content.ts"

// In Node, dompurify's default export is the createDOMPurify factory;
// the published types only model the browser-bound instance, hence
// the narrow cast through unknown.
const createDOMPurify = DOMPurify as unknown as (window: unknown) => typeof DOMPurify

test("splitByFences separates prose and code", () => {
  const segs = splitByFences("hello\n\n```ts\nconst a = 1\n```\n\nbye")
  assert.deepEqual(
    segs.map((s) => s.type),
    ["markdown", "code", "markdown"],
  )
  const code = segs[1]
  assert.equal(code.type, "code")
  if (code.type === "code") {
    assert.equal(code.lang, "ts")
    assert.equal(code.code, "const a = 1")
  }
})

test("splitByFences takes the first info word as the language", () => {
  const segs = splitByFences("```python title=demo.py\nx = 1\n```")
  assert.equal(segs.length, 1)
  assert.equal(segs[0].type, "code")
  if (segs[0].type === "code") assert.equal(segs[0].lang, "python")
})

test("splitByFences treats an unclosed fence as code to EOF", () => {
  const segs = splitByFences("text\n```js\nnever closed")
  assert.equal(segs[segs.length - 1].type, "code")
})

test("splitByFences handles tilde fences and longer closers", () => {
  const segs = splitByFences("~~~rust\nfn main() {}\n~~~~")
  assert.equal(segs[0].type, "code")
  if (segs[0].type === "code") assert.equal(segs[0].lang, "rust")
})

test("containsMath detects inline and block math", () => {
  assert.equal(containsMath("the formula $x^2 + y^2$ holds"), true)
  assert.equal(containsMath("$$\n\\int_0^1 x \\, dx\n$$"), true)
  assert.equal(containsMath("plain prose, no math"), false)
})

test("containsMath ignores prices, code fences and inline code", () => {
  assert.equal(containsMath("it costs $5 and $10 total"), false)
  assert.equal(containsMath("```sh\necho $HOME/$USER\n```"), false)
  assert.equal(containsMath("run `$a + $b` in the shell"), false)
})

test("isInlineMathContent rejects whitespace-padded content", () => {
  assert.equal(isInlineMathContent("x^2"), true)
  assert.equal(isInlineMathContent(" x^2"), false)
  assert.equal(isInlineMathContent("x^2 "), false)
  assert.equal(isInlineMathContent("hello world"), false)
  assert.equal(isInlineMathContent(""), false)
})

test("extractMath splits inline and block math in order", () => {
  const parts = extractMath("a $x+1$ b $$y=2$$ c")
  assert.deepEqual(
    parts.map((p) => p.type),
    ["markdown", "math", "markdown", "math", "markdown"],
  )
  const m1 = parts[1]
  assert.equal(m1.type, "math")
  if (m1.type === "math") {
    assert.equal(m1.tex, "x+1")
    assert.equal(m1.display, false)
  }
  const m2 = parts[3]
  assert.equal(m2.type, "math")
  if (m2.type === "math") assert.equal(m2.display, true)
})

test("extractMath leaves $ inside inline code alone", () => {
  const parts = extractMath("use `$x$` literally and $y^2$ as math")
  const maths = parts.filter((p) => p.type === "math")
  assert.equal(maths.length, 1)
  if (maths[0].type === "math") assert.equal(maths[0].tex, "y^2")
})

test("extractMath leaves prices as markdown", () => {
  const parts = extractMath("only $5 and $10 here")
  assert.equal(parts.every((p) => p.type === "markdown"), true)
})

test("containsMermaid / containsCode / needsRichRendering", () => {
  const diagram = "```mermaid\ngraph TD\n A-->B\n```"
  assert.equal(containsMermaid(diagram), true)
  assert.equal(containsCode(diagram), true)
  assert.equal(needsRichRendering(diagram), true)
  assert.equal(containsMermaid("```ts\nconst a = 1\n```"), false)
  assert.equal(needsRichRendering("```ts\nconst a = 1\n```"), true)
  assert.equal(needsRichRendering("just prose"), false)
  assert.equal(needsRichRendering("math only: $e^{i\\pi} + 1 = 0$"), true)
})

test("shikiLangFor resolves aliases and rejects unknown languages", () => {
  assert.equal(shikiLangFor("ts"), "typescript")
  assert.equal(shikiLangFor("tsx"), "tsx")
  assert.equal(shikiLangFor("py"), "python")
  assert.equal(shikiLangFor("sh"), "bash")
  assert.equal(shikiLangFor("golang"), "go")
  assert.equal(shikiLangFor("C++"), "cpp")
  assert.equal(shikiLangFor("brainfuck"), null)
  assert.equal(shikiLangFor(""), null)
  assert.equal(shikiLangFor("mermaid"), null)
})

test("escapeHtml escapes the dangerous characters", () => {
  assert.equal(escapeHtml(`<a href="x">&</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;")
})

test("mermaid config renders labels as native SVG text (root htmlLabels off)", () => {
  // Regression, round 2: the diagram-scoped flowchart.htmlLabels key
  // alone is ignored by mermaid 12.4.0 — diagrams came out with HTML
  // labels inside <foreignObject>, whose nested HTML DOMPurify strips
  // in a real browser DOM, leaving empty boxes. The ROOT htmlLabels
  // key is the one that takes effect (verified in Chromium against
  // the pinned build); it must stay false so labels are emitted as
  // native SVG <text> elements.
  for (const dark of [true, false]) {
    const cfg = mermaidConfigFor(dark)
    assert.equal(cfg.htmlLabels, false)
    assert.equal(cfg.flowchart.htmlLabels, false)
  }
  assert.equal(mermaidConfigFor(true).theme, "dark")
  assert.equal(mermaidConfigFor(false).theme, "default")
  assert.equal(RICH_SANITIZE_OPTIONS.USE_PROFILES.svg, true)
  assert.equal(RICH_SANITIZE_OPTIONS.USE_PROFILES.html, true)
})

test("sanitized mermaid output keeps the actual label text", () => {
  // Fixture: verbatim mermaid@12.4.0 render of
  //   graph TD / A[Start] --> B[Render] / B --> C[Done]
  // produced in Chromium with mermaidConfigFor(true). The assertion
  // that matters is on the label TEXT in text-bearing elements after
  // the app's real sanitize pass — the round-1 test only asserted
  // the <foreignObject> wrapper survived, which is exactly how empty
  // boxes shipped behind a green suite.
  const svg = readFileSync(
    new URL("./fixtures/mermaid-flowchart-svg-labels.svg", import.meta.url),
    "utf8",
  )
  assert.ok(
    !svg.includes("foreignObject"),
    "fixture must use SVG-text labels, not foreignObject",
  )
  const { window } = parseHTML("<!doctype html><html><head></head><body></body></html>")
  const purify = createDOMPurify(window)
  const clean = purify.sanitize(svg, RICH_SANITIZE_OPTIONS)
  const { document } = parseHTML(
    `<!doctype html><html><head></head><body>${clean}</body></html>`,
  )
  const labelTexts = Array.from(document.querySelectorAll("text")).map((el) =>
    el.textContent?.trim(),
  )
  for (const label of ["Start", "Render", "Done"]) {
    assert.ok(
      labelTexts.includes(label),
      `label "${label}" must survive sanitization as SVG text, got ${JSON.stringify(labelTexts)}`,
    )
  }
})
