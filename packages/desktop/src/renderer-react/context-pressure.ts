/**
 * context-pressure.ts — the context meter's honest core (DeepSeek
 * Harness study, pattern P8).
 *
 * DSH's token meter never pretends to know the live prompt size: its
 * pressure figure is the last provider-reported prompt size, and the
 * UI labels it as such. GBD has exactly that number — the input-token
 * count of the most recent usage event — plus the selected model's
 * context window from the model catalog. When either is unknown the
 * meter is absent rather than estimated: no fabricated precision.
 */

import type { UsageInfo } from "./transcript-events.ts"

export type ContextPressure = {
  /** Input tokens of the most recent provider call. */
  lastPromptTokens: number
  /** The selected model's context window, in tokens. */
  contextWindow: number
  /** lastPromptTokens / contextWindow, clamped to [0, 1]. */
  ratio: number
}

export function contextPressure(
  lastUsage: UsageInfo | null | undefined,
  contextLength: number | undefined,
): ContextPressure | null {
  const tokens = lastUsage?.inputTokens
  if (typeof tokens !== "number" || !Number.isFinite(tokens) || tokens <= 0) return null
  if (typeof contextLength !== "number" || !Number.isFinite(contextLength) || contextLength <= 0) return null
  return {
    lastPromptTokens: tokens,
    contextWindow: contextLength,
    ratio: Math.min(1, Math.max(0, tokens / contextLength)),
  }
}
