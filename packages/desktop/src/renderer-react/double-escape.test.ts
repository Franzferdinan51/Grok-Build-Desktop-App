import { test } from "node:test"
import assert from "node:assert/strict"
import { createDoubleEscapeDetector } from "./double-escape.ts"

test("a single Escape never fires", () => {
  const d = createDoubleEscapeDetector()
  assert.equal(d(1_000), false)
})

test("a second Escape within 500 ms fires, then the detector resets", () => {
  const d = createDoubleEscapeDetector()
  assert.equal(d(1_000), false)
  assert.equal(d(1_400), true)
  // Reset: the next press is a fresh first press, not a third strike.
  assert.equal(d(1_500), false)
  assert.equal(d(1_900), true)
})

test("a second Escape outside the window starts a new pair", () => {
  const d = createDoubleEscapeDetector()
  assert.equal(d(1_000), false)
  assert.equal(d(1_600), false) // 600 ms later — too slow, becomes press one
  assert.equal(d(1_900), true) // 300 ms after that — completes the pair
})

test("the window is configurable", () => {
  const d = createDoubleEscapeDetector(200)
  assert.equal(d(0), false)
  assert.equal(d(250), false)
  assert.equal(d(400), true)
})
