// poll-policy.ts — background-probe cadence (resource diet R2,
// docs/CHAT-COMPETITOR-TEARDOWN.md).
//
// The status bar probes grok-local / SystemOne / LM Studio status.
// While the window is visible that freshness is worth 30 s; while
// hidden, nobody is looking — the cadence backs off 6x and the
// poll body itself also no-ops, so a hidden window costs timer
// wakeups only, minutes apart. Becoming visible again re-arms at
// the fast cadence and refreshes immediately (StatusBar's
// visibilitychange handler).

export const STATUS_POLL_VISIBLE_MS = 30_000
export const STATUS_POLL_HIDDEN_MS = 180_000

export function statusPollIntervalMs(hidden: boolean): number {
  return hidden ? STATUS_POLL_HIDDEN_MS : STATUS_POLL_VISIBLE_MS
}
