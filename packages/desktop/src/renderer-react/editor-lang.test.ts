import { test } from "node:test"
import assert from "node:assert/strict"
import { langIdFor } from "./editor-lang.ts"

test("langIdFor maps extensions", () => {
  assert.equal(langIdFor("a/b.tsx"), "typescript")
  assert.equal(langIdFor("a.js"), "javascript")
  assert.equal(langIdFor("a.json"), "json")
  assert.equal(langIdFor("README.md"), "markdown")
  assert.equal(langIdFor("s.css"), "css")
  assert.equal(langIdFor("i.html"), "html")
  assert.equal(langIdFor("m.py"), "python")
  assert.equal(langIdFor("m.rs"), "rust")
  assert.equal(langIdFor("data.bin"), "plain")
})
