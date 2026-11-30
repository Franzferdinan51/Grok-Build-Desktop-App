import assert from "node:assert/strict"
import { existsSync, mkdtempSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { AuthRateLimiter, loadOrCreateToken, tokenEquals } from "./auth.ts"

test("tokenEquals: exact match only, constant-time shape", () => {
  assert.equal(tokenEquals("s3cret-token", "s3cret-token"), true)
  assert.equal(tokenEquals("s3cret-token", "s3cret-tokem"), false)
  assert.equal(tokenEquals("short", "a-much-longer-token"), false)
  assert.equal(tokenEquals("", "x"), false)
  assert.equal(tokenEquals(undefined, "x"), false)
  assert.equal(tokenEquals(42, "x"), false)
})

test("loadOrCreateToken: creates 0600 file once, then reuses it", () => {
  const dir = mkdtempSync(join(tmpdir(), "gateway-auth-"))
  const first = loadOrCreateToken(dir)
  assert.equal(first.created, true)
  assert.ok(first.token.length >= 32)
  assert.ok(existsSync(first.path))
  assert.equal(statSync(first.path).mode & 0o777, 0o600)
  const second = loadOrCreateToken(dir)
  assert.equal(second.created, false)
  assert.equal(second.token, first.token)
})

test("AuthRateLimiter: locks after max failures, success clears", () => {
  const limiter = new AuthRateLimiter({ maxFailures: 3, windowMs: 60_000, lockoutMs: 30_000 })
  const t0 = 1_000_000
  assert.equal(limiter.isLocked("ip1", t0), false)
  limiter.recordFailure("ip1", t0)
  limiter.recordFailure("ip1", t0 + 1)
  assert.equal(limiter.isLocked("ip1", t0 + 2), false)
  limiter.recordFailure("ip1", t0 + 3)
  assert.equal(limiter.isLocked("ip1", t0 + 4), true)
  assert.equal(limiter.isLocked("ip1", t0 + 31_000), false)
  limiter.recordFailure("ip2", t0)
  limiter.recordSuccess("ip2")
  limiter.recordFailure("ip2", t0 + 1)
  limiter.recordFailure("ip2", t0 + 2)
  assert.equal(limiter.isLocked("ip2", t0 + 3), false)
})
