import { test } from "node:test"
import assert from "node:assert/strict"
import {
  CHAT_MEASURE_PX,
  COMPOSER_MAX_HEIGHT_PX,
  COMPOSER_MIN_HEIGHT_PX,
  composerHeightFor,
  shouldStickToBottom,
} from "./chat-layout.ts"

test("the chat measure is one fixed column width", () => {
  assert.equal(CHAT_MEASURE_PX, 800)
})

test("stick: at the bottom follows streaming", () => {
  assert.equal(shouldStickToBottom({ scrollTop: 500, clientHeight: 500, scrollHeight: 1000 }), true)
})

test("stick: within the threshold still follows", () => {
  assert.equal(shouldStickToBottom({ scrollTop: 450, clientHeight: 500, scrollHeight: 1000 }), true)
})

test("stick: scrolled up beyond the threshold releases the view", () => {
  assert.equal(shouldStickToBottom({ scrollTop: 100, clientHeight: 500, scrollHeight: 1000 }), false)
})

test("stick: a transcript shorter than the viewport counts as at-bottom", () => {
  assert.equal(shouldStickToBottom({ scrollTop: 0, clientHeight: 800, scrollHeight: 300 }), true)
})

test("stick: a custom threshold is honoured", () => {
  assert.equal(shouldStickToBottom({ scrollTop: 400, clientHeight: 500, scrollHeight: 1000 }, 50), false)
  assert.equal(shouldStickToBottom({ scrollTop: 400, clientHeight: 500, scrollHeight: 1000 }, 150), true)
})

test("composer height passes through content height inside the bounds", () => {
  assert.equal(composerHeightFor(120), 120)
})

test("composer height clamps at the one-line minimum", () => {
  assert.equal(composerHeightFor(10), COMPOSER_MIN_HEIGHT_PX)
  assert.equal(composerHeightFor(0), COMPOSER_MIN_HEIGHT_PX)
})

test("composer height clamps at the growth cap", () => {
  assert.equal(composerHeightFor(900), COMPOSER_MAX_HEIGHT_PX)
})

test("composer height falls back to resting height for bad measurements", () => {
  assert.equal(composerHeightFor(Number.NaN), COMPOSER_MIN_HEIGHT_PX)
  assert.equal(composerHeightFor(-5), COMPOSER_MIN_HEIGHT_PX)
})
