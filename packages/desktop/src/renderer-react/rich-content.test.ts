import { test } from "node:test"
import assert from "node:assert/strict"
import {
  containsCode,
  containsMath,
  containsMermaid,
  escapeHtml,
  extractMath,
  isInlineMathContent,
  needsRichRendering,
  RICH_SANITIZE_OPTIONS,
  shikiLangFor,
  splitByFences,
} from "./rich-content.ts"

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

test("rich sanitize options keep mermaid labels (foreignObject allow-listed)", () => {
  // Mermaid labels live in <foreignObject>; DOMPurify strips the tag
  // unless it is explicitly added. Losing this regresses every
  // diagram to empty boxes.
  assert.ok(RICH_SANITIZE_OPTIONS.ADD_TAGS.includes("foreignObject"))
  assert.equal(RICH_SANITIZE_OPTIONS.USE_PROFILES.svg, true)
  assert.equal(RICH_SANITIZE_OPTIONS.USE_PROFILES.html, true)
})
