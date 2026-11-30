/**
 * ws.ts — minimal RFC 6455 WebSocket server implementation.
 *
 * Node has a WebSocket client but no server; rather than adding a
 * dependency (offline-first repo, no new downloads), the gateway speaks
 * just enough of the protocol itself: handshake, text frames (incl.
 * fragmentation), ping/pong, close. Server frames are unmasked; client
 * frames must be masked, per the RFC.
 */
import { createHash } from "node:crypto"
import type { Socket } from "node:net"

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

export function websocketAccept(key: string): string {
  return createHash("sha1").update(key + WS_GUID).digest("base64")
}

export function encodeFrame(opcode: number, payload: string | Buffer): Buffer {
  const data = typeof payload === "string" ? Buffer.from(payload, "utf8") : payload
  const len = data.length
  let header: Buffer
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len])
  } else if (len < 65_536) {
    header = Buffer.alloc(4)
    header[0] = 0x80 | opcode
    header[1] = 126
    header.writeUInt16BE(len, 2)
  } else {
    header = Buffer.alloc(10)
    header[0] = 0x80 | opcode
    header[1] = 127
    header.writeBigUInt64BE(BigInt(len), 2)
  }
  return Buffer.concat([header, data])
}

export type WsFrame = { fin: boolean; opcode: number; payload: Buffer }

/** Incremental frame parser: feed bytes, get whole frames back. */
export class FrameParser {
  private buffer: Buffer = Buffer.alloc(0)

  push(chunk: Buffer): WsFrame[] {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk
    const frames: WsFrame[] = []
    for (;;) {
      const frame = this.tryParse()
      if (!frame) break
      frames.push(frame)
    }
    return frames
  }

  private tryParse(): WsFrame | null {
    const buf = this.buffer
    if (buf.length < 2) return null
    const fin = (buf[0] & 0x80) !== 0
    const opcode = buf[0] & 0x0f
    const masked = (buf[1] & 0x80) !== 0
    let len = buf[1] & 0x7f
    let offset = 2
    if (len === 126) {
      if (buf.length < offset + 2) return null
      len = buf.readUInt16BE(offset)
      offset += 2
    } else if (len === 127) {
      if (buf.length < offset + 8) return null
      len = Number(buf.readBigUInt64BE(offset))
      offset += 8
    }
    let mask: Buffer | null = null
    if (masked) {
      if (buf.length < offset + 4) return null
      mask = buf.subarray(offset, offset + 4)
      offset += 4
    }
    if (buf.length < offset + len) return null
    let payload = buf.subarray(offset, offset + len)
    if (mask) {
      const unmasked = Buffer.alloc(len)
      for (let i = 0; i < len; i++) unmasked[i] = payload[i] ^ mask[i % 4]
      payload = unmasked
    } else {
      payload = Buffer.from(payload)
    }
    this.buffer = buf.subarray(offset + len)
    return { fin, opcode, payload }
  }
}

export type WsHandlers = {
  onMessage: (text: string) => void
  onClose: () => void
}

/** One upgraded connection. Text messages are reassembled from fragments. */
export class WsConnection {
  private socket: Socket
  private parser = new FrameParser()
  private fragments: Buffer[] = []
  private handlers: WsHandlers
  closed = false

  constructor(socket: Socket, handlers: WsHandlers) {
    this.socket = socket
    this.handlers = handlers
    socket.on("data", (chunk: Buffer) => this.onData(chunk))
    socket.on("close", () => this.markClosed())
    socket.on("error", () => this.markClosed())
  }

  private markClosed(): void {
    if (this.closed) return
    this.closed = true
    this.handlers.onClose()
  }

  private onData(chunk: Buffer): void {
    let frames: WsFrame[]
    try {
      frames = this.parser.push(chunk)
    } catch {
      this.close(1002, "frame parse error")
      return
    }
    for (const frame of frames) {
      if (frame.opcode === 0x8) { // close
        this.sendRaw(encodeFrame(0x8, Buffer.alloc(0)))
        this.socket.end()
        this.markClosed()
        return
      }
      if (frame.opcode === 0x9) { // ping -> pong
        this.sendRaw(encodeFrame(0xA, frame.payload))
        continue
      }
      if (frame.opcode === 0xA) continue // pong
      if (frame.opcode === 0x1 || frame.opcode === 0x2 || frame.opcode === 0x0) {
        this.fragments.push(frame.payload)
        if (frame.fin) {
          const text = Buffer.concat(this.fragments).toString("utf8")
          this.fragments = []
          this.handlers.onMessage(text)
        }
      }
    }
  }

  private sendRaw(buf: Buffer): void {
    if (!this.closed) {
      try { this.socket.write(buf) } catch { /* peer gone */ }
    }
  }

  send(text: string): void {
    this.sendRaw(encodeFrame(0x1, text))
  }

  sendJson(value: unknown): void {
    this.send(JSON.stringify(value))
  }

  close(code = 1000, _reason = ""): void {
    if (this.closed) return
    const payload = Buffer.alloc(2)
    payload.writeUInt16BE(code, 0)
    this.sendRaw(encodeFrame(0x8, payload))
    this.socket.end()
    this.markClosed()
  }
}

/** Perform the HTTP -> WebSocket upgrade handshake. Returns false when rejected. */
export function acceptUpgrade(headers: Record<string, string | string[] | undefined>, socket: Socket): boolean {
  const key = headers["sec-websocket-key"]
  if (typeof key !== "string" || !key) {
    socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n")
    socket.destroy()
    return false
  }
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
    "Upgrade: websocket\r\n" +
    "Connection: Upgrade\r\n" +
    `Sec-WebSocket-Accept: ${websocketAccept(key)}\r\n\r\n`,
  )
  return true
}
