/**
 * stream-coalesce.ts — frame-coalesced publication for streaming
 * transcript updates (DeepSeek Harness study, pattern P5).
 *
 * DSH publishes durable conversation events immediately but batches
 * transient streaming chunks to an animation-frame cadence, so a fast
 * token stream costs one render per frame instead of one per chunk.
 * GBD's Agents window applied every ACP chunk straight into React
 * state; this coalescer is the batching seam: callers push entries,
 * the sink receives them in order, once per scheduled frame.
 *
 * Structural updates (errors, run end, persistence) must NOT ride the
 * buffer — callers flush first (flushNow) or bypass it entirely, so
 * ordering against the durable state is never inverted.
 */

/** Schedules `cb` for the next frame; returns a cancel function. */
export type FrameScheduler = (cb: () => void) => () => void

export type LogCoalescer<T> = {
  /** Buffer one item; schedules a frame if none is pending. */
  push: (item: T) => void
  /** Apply everything buffered right now and cancel the frame. */
  flushNow: () => void
  /** Drop the pending frame without applying (teardown). */
  cancelPending: () => void
  /** Items currently buffered (test/diagnostic visibility). */
  pendingCount: () => number
}

export function createLogCoalescer<T>(apply: (items: T[]) => void, schedule: FrameScheduler): LogCoalescer<T> {
  let buffer: T[] = []
  let cancel: (() => void) | null = null

  const drain = () => {
    if (buffer.length === 0) return
    const items = buffer
    buffer = []
    apply(items)
  }

  return {
    push(item) {
      buffer.push(item)
      if (!cancel) {
        cancel = schedule(() => {
          cancel = null
          drain()
        })
      }
    },
    flushNow() {
      if (cancel) {
        cancel()
        cancel = null
      }
      drain()
    },
    cancelPending() {
      if (cancel) {
        cancel()
        cancel = null
      }
      buffer = []
    },
    pendingCount: () => buffer.length,
  }
}
