/**
 * auth.ts — gateway token handling.
 *
 * One bearer token for the whole gateway. It is generated on first run,
 * stored at ~/.grok-local/gateway-token with 0600 permissions (or supplied
 * via GROK_GATEWAY_TOKEN), printed ONCE at startup, and compared in
 * constant time. It is never put in a URL and never logged after startup.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

export const TOKEN_FILENAME = "gateway-token"

export function tokenFilePath(home: string = join(homedir(), ".grok-local")): string {
  return join(home, TOKEN_FILENAME)
}

/** Load the stored token, generating + persisting one (0600) when absent. */
export function loadOrCreateToken(home?: string): { token: string; created: boolean; path: string } {
  const fromEnv = process.env.GROK_GATEWAY_TOKEN?.trim()
  if (fromEnv) return { token: fromEnv, created: false, path: "(env GROK_GATEWAY_TOKEN)" }
  const path = tokenFilePath(home)
  if (existsSync(path)) {
    const token = readFileSync(path, "utf8").trim()
    if (token) {
      try { chmodSync(path, 0o600) } catch { /* best effort */ }
      return { token, created: false, path }
    }
  }
  const token = randomBytes(32).toString("hex")
  writeFileSync(path, `${token}\n`, { mode: 0o600 })
  try { chmodSync(path, 0o600) } catch { /* best effort */ }
  return { token, created: true, path }
}

/** Constant-time comparison (both sides hashed first so length leaks nothing). */
export function tokenEquals(candidate: unknown, expected: string): boolean {
  if (typeof candidate !== "string" || !candidate) return false
  const a = createHash("sha256").update(candidate).digest()
  const b = createHash("sha256").update(expected).digest()
  return timingSafeEqual(a, b)
}

/**
 * Per-key auth failure limiter: after `maxFailures` failures inside the
 * window, the key is locked out for `lockoutMs`. A success clears the key.
 */
export class AuthRateLimiter {
  private failures = new Map<string, { count: number; firstAt: number; lockedUntil: number }>()
  private maxFailures: number
  private windowMs: number
  private lockoutMs: number

  constructor(options: { maxFailures?: number; windowMs?: number; lockoutMs?: number } = {}) {
    this.maxFailures = options.maxFailures ?? 5
    this.windowMs = options.windowMs ?? 60_000
    this.lockoutMs = options.lockoutMs ?? 60_000
  }

  isLocked(key: string, now: number = Date.now()): boolean {
    const entry = this.failures.get(key)
    return Boolean(entry && entry.lockedUntil > now)
  }

  recordFailure(key: string, now: number = Date.now()): boolean {
    const entry = this.failures.get(key)
    if (!entry || now - entry.firstAt > this.windowMs) {
      this.failures.set(key, { count: 1, firstAt: now, lockedUntil: 0 })
      return false
    }
    entry.count += 1
    if (entry.count >= this.maxFailures) entry.lockedUntil = now + this.lockoutMs
    return entry.lockedUntil > now
  }

  recordSuccess(key: string): void {
    this.failures.delete(key)
  }
}
