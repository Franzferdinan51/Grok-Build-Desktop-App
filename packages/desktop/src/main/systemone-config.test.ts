import assert from "node:assert/strict"
import { mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { applySystemOnePins, parseSystemOnePins, setSystemOnePins } from "./systemone-config.ts"

const SAMPLE = `# grok-local config — header comment
[ui]
theme = "dark" # keep me

[systemone]
shim_port = 8766
urls = ["http://127.0.0.1:8766/v1/systemone/route"]
thinking = "auto" # routed per task
model_selection = "pinned"

[model.example]
model = "some-model"
thinking = "not-the-pin"
`

test("value change preserves everything else byte-for-byte", () => {
  const out = applySystemOnePins(SAMPLE, { thinking: "high" })
  const expected = SAMPLE.replace('thinking = "auto" # routed per task', 'thinking = "high" # routed per task')
  assert.equal(out, expected)
  // The [model.example] thinking key is a different section and untouched.
  assert.match(out, /thinking = "not-the-pin"/)
})

test("both pins change together; untouched pin keeps its bytes", () => {
  const out = applySystemOnePins(SAMPLE, { thinking: "ultra", modelSelection: "auto" })
  assert.match(out, /thinking = "ultra" # routed per task/)
  assert.match(out, /model_selection = "auto"/)
  assert.match(out, /shim_port = 8766/)
})

test("missing key is inserted inside [systemone], after its last content line", () => {
  const input = `[systemone]\nshim_port = 8766\n\n[other]\nx = 1\n`
  const out = applySystemOnePins(input, { modelSelection: "auto" })
  assert.equal(out, `[systemone]\nshim_port = 8766\nmodel_selection = "auto"\n\n[other]\nx = 1\n`)
})

test("missing [systemone] section is appended without touching existing bytes", () => {
  const input = `[ui]\ntheme = "dark"\n`
  const out = applySystemOnePins(input, { thinking: "low", modelSelection: "auto" })
  assert.equal(out, `[ui]\ntheme = "dark"\n[systemone]\nthinking = "low"\nmodel_selection = "auto"\n`)
  assert.ok(out.startsWith(input))
})

test("missing section on a file without trailing newline", () => {
  const out = applySystemOnePins(`[ui]\ntheme = "dark"`, { thinking: "off" })
  assert.equal(out, `[ui]\ntheme = "dark"\n[systemone]\nthinking = "off"\n`)
})

test("empty file gains a [systemone] section", () => {
  assert.equal(applySystemOnePins("", { modelSelection: "auto" }), `[systemone]\nmodel_selection = "auto"\n`)
})

test("commented-out keys are not rewritten; a real key is inserted instead", () => {
  const input = `[systemone]\n# thinking = "low"\nshim_port = 8766\n`
  const out = applySystemOnePins(input, { thinking: "high" })
  assert.equal(out, `[systemone]\n# thinking = "low"\nshim_port = 8766\nthinking = "high"\n`)
})

test("invalid values are rejected with a clear error and nothing changes", () => {
  assert.throws(() => applySystemOnePins(SAMPLE, { thinking: "ludicrous" }), /Invalid thinking "ludicrous"/)
  assert.throws(() => applySystemOnePins(SAMPLE, { modelSelection: "manual" }), /Invalid model_selection "manual"/)
  assert.throws(() => applySystemOnePins(SAMPLE, { modelSelection: "some-model" }), /Invalid model_selection/)
  assert.throws(() => applySystemOnePins(SAMPLE, { thinking: "" }), /Invalid thinking/)
})

test("every documented thinking level is accepted", () => {
  for (const level of ["off", "low", "medium", "high", "xhigh", "ultra", "auto"]) {
    assert.equal(parseSystemOnePins(applySystemOnePins(SAMPLE, { thinking: level })).thinking, level)
  }
})

test("writing the current values is idempotent", () => {
  assert.equal(applySystemOnePins(SAMPLE, { thinking: "auto", modelSelection: "pinned" }), SAMPLE)
  const once = applySystemOnePins(SAMPLE, { thinking: "xhigh" })
  assert.equal(applySystemOnePins(once, { thinking: "xhigh" }), once)
})

test("empty patch is a no-op", () => {
  assert.equal(applySystemOnePins(SAMPLE, {}), SAMPLE)
})

test("parseSystemOnePins applies the pinned/auto defaults", () => {
  assert.deepEqual(parseSystemOnePins(""), { thinking: "auto", modelSelection: "pinned" })
  assert.deepEqual(parseSystemOnePins(SAMPLE), { thinking: "auto", modelSelection: "pinned" })
})

test("setSystemOnePins round-trips through a temp file and confirms on disk", async () => {
  const dir = await mkdtemp(join(tmpdir(), "systemone-pins-"))
  const path = join(dir, "config.toml")
  await writeFile(path, SAMPLE, "utf8")
  const pins = await setSystemOnePins({ thinking: "medium" }, path)
  assert.deepEqual(pins, { thinking: "medium", modelSelection: "pinned" })
  const onDisk = await readFile(path, "utf8")
  assert.equal(onDisk, SAMPLE.replace('thinking = "auto"', 'thinking = "medium"'))
  await assert.rejects(() => setSystemOnePins({ modelSelection: "bogus" }, path), /Invalid model_selection/)
  assert.equal(await readFile(path, "utf8"), onDisk)
})
