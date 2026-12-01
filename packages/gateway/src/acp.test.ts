import assert from "node:assert/strict"
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import {
  acpProbeFromInitialize, backgroundWorkFromUpdate, isPausedToolUpdate,
  promptMessageIdFromResult, runAcpPrompt, type AcpProbe,
} from "./acp.ts"

test("acpProbeFromInitialize records the negotiated version and raw capabilities", () => {
  const probe = acpProbeFromInitialize({ protocolVersion: 1, agentCapabilities: { loadSession: true }, authMethods: [{ id: "xai.api_key" }] })
  assert.equal(probe.protocolVersion, 1)
  assert.deepEqual(probe.agentCapabilities, { loadSession: true })
  assert.deepEqual(probe.authMethodIds, ["xai.api_key"])
})

test("v2-shaped fields are tolerated: messageId, background list, paused status", () => {
  assert.equal(promptMessageIdFromResult({ stopReason: "end_turn", messageId: "msg-9" }), "msg-9")
  assert.equal(promptMessageIdFromResult({ stopReason: "end_turn" }), null)
  assert.deepEqual(backgroundWorkFromUpdate({ background: [{ id: "t1" }] }), [{ id: "t1" }])
  assert.equal(backgroundWorkFromUpdate({ sessionUpdate: "plan" }), null)
  assert.equal(isPausedToolUpdate({ status: "paused" }), true)
  assert.equal(isPausedToolUpdate({ status: "completed" }), false)
})

test("run tolerates unknown notifications, paused/background/replay updates and a v2-shaped prompt response", async () => {
  const root = await mkdtemp(join(tmpdir(), "gateway-acp-v2-"))
  const fixture = join(root, "fixture.mjs")
  const wrapper = join(root, process.platform === "win32" ? "grok-fixture.cmd" : "grok-fixture")
  await writeFile(fixture, `import readline from "node:readline"\nconst rl = readline.createInterface({ input: process.stdin })\nconst send = (message) => process.stdout.write(JSON.stringify(message) + "\\n")\nrl.on("line", (line) => {\n  const message = JSON.parse(line)\n  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true }, authMethods: [{ id: "xai.api_key" }] } })\n  else if (message.method === "session/new") send({ jsonrpc: "2.0", id: message.id, result: { sessionId: "fixture-session" } })\n  else if (message.method === "session/prompt") {\n    send({ jsonrpc: "2.0", method: "session/update", params: { update: { sessionUpdate: "some_future_update", detail: 1 } } })\n    send({ jsonrpc: "2.0", method: "future/notification", params: {} })\n    send({ jsonrpc: "2.0", method: "session/update", params: { update: { sessionUpdate: "tool_call_update", toolCallId: "tc1", status: "paused" } } })\n    send({ jsonrpc: "2.0", method: "session/update", params: { update: { sessionUpdate: "state_update", background: [{ kind: "terminal", id: "t1" }] } } })\n    send({ jsonrpc: "2.0", method: "session/update", params: { update: { sessionUpdate: "replay_complete" } } })\n    send({ jsonrpc: "2.0", method: "session/update", params: { update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "done" } } } })\n    send({ jsonrpc: "2.0", id: message.id, result: { stopReason: "end_turn", messageId: "msg-42" } })\n  }\n})\n`)
  await writeFile(wrapper, process.platform === "win32" ? `@echo off\r\n"${process.execPath}" "${fixture}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${fixture}" "$@"\n`)
  if (process.platform !== "win32") await chmod(wrapper, 0o755)
  try {
    const probes: AcpProbe[] = []
    const holder: { items: Array<Record<string, any>> | null } = { items: null }
    let replayed = false
    let pausedSeen = false
    const result = await runAcpPrompt("hello", { cli: wrapper, cwd: root }, {
      onProbe: (p) => { probes.push(p) },
      onBackgroundWork: (items) => { holder.items = items },
      onReplayComplete: () => { replayed = true },
      onUpdate: (update) => { if (isPausedToolUpdate(update)) pausedSeen = true },
    })
    assert.equal(result.text, "done")
    assert.equal(result.messageId, "msg-42")
    assert.equal(result.probe?.protocolVersion, 1)
    assert.equal(probes[0]?.protocolVersion, 1)
    assert.deepEqual(holder.items, [{ kind: "terminal", id: "t1" }])
    assert.equal(replayed, true)
    assert.equal(pausedSeen, true)
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  }
})
