/**
 * double-escape.ts — the double-Escape stop gesture (DeepSeek
 * Harness study, pattern P16).
 *
 * DSH stops a running turn on two Escape presses within 500 ms —
 * close enough together to be deliberate, far enough apart that a
 * single Esc (dismiss a menu, clear a state) never kills work by
 * accident. This detector is the whole decision: feed it press
 * timestamps, it answers true exactly on the completing press, then
 * resets so the next press starts a fresh pair.
 */

export function createDoubleEscapeDetector(windowMs = 500): (now: number) => boolean {
  let last = 0
  return (now: number) => {
    if (last > 0 && now - last <= windowMs) {
      last = 0
      return true
    }
    last = now
    return false
  }
}
