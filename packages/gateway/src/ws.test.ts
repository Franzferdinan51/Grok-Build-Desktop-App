import assert from "node:assert/strict"
import test from "node:test"
import { encodeFrame, FrameParser, websocketAccept } from "./ws.ts"

test("websocketAccept: RFC 6455 example vector", () => {
  assert.equal(websocketAccept("dGhlIHNhbXBsZSBub25jZQ=="), "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=")
})

function maskedClientFrame(opcode: number, text: string): Buffer {
  const data = Buffer.from(text, "utf8")
  const mask = Buffer.from([0x12, 0x34, 0x56, 0x78])
  const masked = Buffer.alloc(data.length)
  for (let i = 0; i < data.length; i++) masked[i] = data[i] ^ mask[i % 4]
  return Buffer.concat([Buffer.from([0x80 | opcode, 0x80 | data.length]), mask, masked])
}

test("FrameParser: decodes a masked client text frame, incl. split delivery", () => {
  const frame = maskedClientFrame(0x1, "hello gateway")
  const parser = new FrameParser()
  assert.deepEqual(parser.push(frame.subarray(0, 3)), [])
  const frames = parser.push(frame.subarray(3))
  assert.equal(frames.length, 1)
  assert.equal(frames[0].fin, true)
  assert.equal(frames[0].opcode, 0x1)
  assert.equal(frames[0].payload.toString("utf8"), "hello gateway")
})

test("encodeFrame -> FrameParser round-trip for server frames (short + 16-bit lengths)", () => {
  const parser = new FrameParser()
  const short = parser.push(encodeFrame(0x1, "hi"))
  assert.equal(short[0].payload.toString("utf8"), "hi")
  const longText = "x".repeat(1_000)
  const long = parser.push(encodeFrame(0x1, longText))
  assert.equal(long[0].payload.toString("utf8"), longText)
})
