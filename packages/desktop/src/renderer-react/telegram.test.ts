import { test } from "node:test"
import assert from "node:assert/strict"
import { formatSeen, rendererTokenAfterSubmit, telegramPhase, telegramPhaseLabel } from "./telegram.ts"
import type { TelegramStatus } from "../preload/index.ts"

const status = (patch: Partial<TelegramStatus>): TelegramStatus => ({ connected: false, ...patch })

test("telegramPhase covers the classic phase ladder", () => {
  assert.equal(telegramPhase(status({})), "setup")
  assert.equal(telegramPhase(status({ hasToken: true })), "saved")
  assert.equal(telegramPhase(status({ hasToken: true, connected: true })), "ready")
  assert.equal(telegramPhase(status({ hasToken: true, connected: true, polling: true })), "live")
  assert.equal(telegramPhase(status({ hasToken: true, error: "401" })), "error")
  assert.equal(telegramPhase(status({ hasToken: true, connected: true, polling: true, coolOffMs: 5000 })), "cooling")
})

test("telegramPhase: connected error is not the error phase (classic rule)", () => {
  assert.equal(telegramPhase(status({ hasToken: true, connected: true, error: "blip" })), "ready")
})

test("telegramPhaseLabel renders classic labels", () => {
  assert.equal(telegramPhaseLabel(status({})), "Not connected")
  assert.equal(telegramPhaseLabel(status({ hasToken: true })), "Token saved · not polling")
  assert.equal(telegramPhaseLabel(status({ hasToken: true, connected: true })), "Token verified")
  assert.equal(telegramPhaseLabel(status({ hasToken: true, connected: true, polling: true })), "Polling live")
  assert.equal(telegramPhaseLabel(status({ hasToken: true, coolOffMs: 61_000 })), "Cooling off 61s")
  assert.equal(telegramPhaseLabel(status({ hasToken: true, error: "401" })), "Connection error")
})

test("formatSeen handles missing timestamps", () => {
  assert.equal(formatSeen(undefined), "Never seen")
  assert.equal(formatSeen(0), "Never seen")
  assert.match(formatSeen(1_700_000_000_000), /2023/)
})

test("rendererTokenAfterSubmit always clears the secret", () => {
  assert.equal(rendererTokenAfterSubmit(), "")
})
