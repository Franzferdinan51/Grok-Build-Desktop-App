import { test } from "node:test"
import assert from "node:assert/strict"
import { parseBrowserDirective } from "./browser-agent-protocol.ts"
import { appendChatEntry, asUrl, buildAgentPrompt, describeAction, publicText, type BrowserPageState } from "./browser-agent.ts"

test("parseBrowserDirective accepts a bare structured action", () => {
  const d = parseBrowserDirective('{"kind":"action","action":{"type":"navigate","url":"https://example.com"}}')
  assert.deepEqual(d, { kind: "action", action: { type: "navigate", url: "https://example.com" } })
})

test("parseBrowserDirective accepts a done directive", () => {
  const d = parseBrowserDirective('{"kind":"done","summary":"Found it."}')
  assert.deepEqual(d, { kind: "done", summary: "Found it." })
})

test("parseBrowserDirective unwraps the Grok CLI structuredOutput envelope", () => {
  const envelope = JSON.stringify({ structuredOutput: { kind: "action", action: { type: "click", selector: "#go" } }, text: "" })
  assert.deepEqual(parseBrowserDirective(envelope), { kind: "action", action: { type: "click", selector: "#go" } })
})

test("parseBrowserDirective unwraps a JSON string in the text field", () => {
  const envelope = JSON.stringify({ text: JSON.stringify({ kind: "done", summary: "All set" }) })
  assert.deepEqual(parseBrowserDirective(envelope), { kind: "done", summary: "All set" })
})

test("parseBrowserDirective still accepts legacy tagged replies", () => {
  const action = parseBrowserDirective('<browser_action>{"type":"scroll","pixels":400}</browser_action>')
  assert.deepEqual(action, { kind: "action", action: { type: "scroll", pixels: 400 } })
  const done = parseBrowserDirective('<browser_done>{"summary":"Wrapped up"}</browser_done>')
  assert.deepEqual(done, { kind: "done", summary: "Wrapped up" })
})

test("parseBrowserDirective rejects malformed or unsafe shapes", () => {
  assert.equal(parseBrowserDirective("no json here"), undefined)
  assert.equal(parseBrowserDirective('{"kind":"action","action":{"type":"navigate"}}'), undefined)
  assert.equal(parseBrowserDirective('{"kind":"action","action":{"type":"teleport","url":"x"}}'), undefined)
  assert.equal(parseBrowserDirective('{"kind":"action","action":{"type":"click_at","x":"1","y":2}}'), undefined)
})

test("parseBrowserDirective strips thinking blocks before parsing", () => {
  const raw = '<thinking>plan</thinking>{"kind":"action","action":{"type":"reload"}}'
  assert.deepEqual(parseBrowserDirective(raw), { kind: "action", action: { type: "reload" } })
})

test("asUrl prefixes https and leaves absolute URLs alone", () => {
  assert.equal(asUrl("example.com"), "https://example.com")
  assert.equal(asUrl("  http://a.test/x "), "http://a.test/x")
  assert.equal(asUrl("https://a.test"), "https://a.test")
  assert.equal(asUrl("   "), "")
})

test("describeAction renders every action family", () => {
  assert.equal(describeAction({ type: "navigate", url: "https://x.test" }), "Opening https://x.test")
  assert.equal(describeAction({ type: "scroll", pixels: -300 }), "Scrolling 300px up")
  assert.equal(describeAction({ type: "scroll", pixels: 300 }), "Scrolling 300px down")
  assert.equal(describeAction({ type: "press", key: "Enter", selector: "#q" }), "Pressing Enter in #q")
  assert.equal(describeAction({ type: "wait", ms: 9000 }), "Waiting 5000ms")
  assert.equal(describeAction({ type: "back" }), "Going back")
})

test("publicText strips protocol tags and thinking", () => {
  const raw = 'hello <browser_action>{"type":"reload"}</browser_action> <thinking>secret</thinking> world'
  assert.equal(publicText(raw), "hello   world")
})

test("buildAgentPrompt embeds page state, controls and step budget", () => {
  const page: BrowserPageState = {
    url: "https://example.com",
    title: "Example",
    text: "Body text",
    screenshotPath: "/tmp/shot.png",
    viewport: { width: 800, height: 600 },
    scroll: { x: 0, y: 10, maxY: 900 },
    controls: [{ selector: "#go", tag: "button", type: "", label: "Go", disabled: false }],
    tools: [],
    webMcpAvailable: false,
  }
  const prompt = buildAgentPrompt("Find the price", page, ["1. Opening https://example.com -> ok"], 3)
  assert.match(prompt, /USER TASK\nFind the price/)
  assert.match(prompt, /#go \| button \| Go/)
  assert.match(prompt, /step 3 of 15/)
  assert.match(prompt, /1\. Opening https:\/\/example\.com -> ok/)
})

test("appendChatEntry skips blanks and trims", () => {
  const start = [{ id: "a", role: "assistant" as const, text: "hi" }]
  assert.equal(appendChatEntry(start, "user", "   ", "b"), start)
  const next = appendChatEntry(start, "user", "  go  ", "b")
  assert.equal(next.length, 2)
  assert.equal(next[1]!.text, "go")
})
