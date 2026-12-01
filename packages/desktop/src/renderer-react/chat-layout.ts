/**
 * chat-layout.ts — pure layout/state helpers for the rebuilt chat
 * surface (docs/CHAT-COMPETITOR-TEARDOWN.md).
 *
 * The numbers here are the ones the competitor teardown measured:
 * one centered measure shared by transcript and composer (C1),
 * threshold stick-to-bottom streaming (C13), and an auto-growing
 * composer input (C3). Keeping them pure makes the chat's feel
 * testable without a DOM.
 */

/** The conversation column's measure, px — transcript rows, the
 *  permission card and the composer all size to it. Wider than
 *  ChatGPT's measured 768 because agent transcripts carry code. */
export const CHAT_MEASURE_PX = 800

/** How close to the bottom (px) the reader must be for streaming to
 *  keep following. Scroll further up than this and the view is
 *  released until the reader returns or sends. */
export const STICK_THRESHOLD_PX = 80

/** Composer input height bounds, px: one line at rest, ~9 lines at
 *  most before the input scrolls internally. */
export const COMPOSER_MIN_HEIGHT_PX = 42
export const COMPOSER_MAX_HEIGHT_PX = 208

export type ScrollMetrics = {
  scrollTop: number
  clientHeight: number
  scrollHeight: number
}

/** True when the reader is at (or within the threshold of) the
 *  bottom of the transcript — the condition under which new streamed
 *  content may move the view. An empty/short transcript counts as
 *  at-bottom. */
export function shouldStickToBottom(m: ScrollMetrics, threshold: number = STICK_THRESHOLD_PX): boolean {
  const distance = m.scrollHeight - (m.scrollTop + m.clientHeight)
  return distance <= threshold
}

/** The height the composer textarea should take for a measured
 *  content height: clamped to [min, max], with a non-finite or
 *  empty measurement falling back to the resting one-line height. */
export function composerHeightFor(
  scrollHeight: number,
  min: number = COMPOSER_MIN_HEIGHT_PX,
  max: number = COMPOSER_MAX_HEIGHT_PX,
): number {
  if (!Number.isFinite(scrollHeight) || scrollHeight <= 0) return min
  return Math.min(max, Math.max(min, Math.round(scrollHeight)))
}
