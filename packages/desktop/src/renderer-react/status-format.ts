/**
 * Status-bar text formatting (UX redesign). The bar is a glanceable
 * surface: short labels and counts only. Full version strings with
 * commit hashes live in Settings → Health, not in permanent chrome.
 */

/** "grok-local 0.7.0 (f44b5927f13f) grok-build 1.0.45 (559751fdcec0)"
 *  → "0.7.0 · grok-build 1.0.45". Strips hashes and the redundant
 *  leading product name (the bar labels the segment itself). */
export function shortVersion(raw: string | undefined | null): string {
  if (!raw) return ""
  return raw
    .replace(/\s*\([0-9a-f]{6,}\)/gi, "")
    .replace(/^grok-local\s+/i, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/ grok-build /, " · grok-build ")
}

/** Relative time for list rows ("2h ago"); full timestamps belong in
 *  tooltips/details, not in every row. */
export function relativeTime(ts: number, now: number = Date.now()): string {
  const diff = Math.max(0, now - ts)
  const sec = Math.floor(diff / 1000)
  if (sec < 45) return "just now"
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h ago`
  const day = Math.floor(hr / 24)
  if (day < 30) return `${day}d ago`
  return new Date(ts).toLocaleDateString()
}

/** Middle-truncate a long path or id for one-line display:
 *  "/Users/…/desktop/Scratch" — keeps the head and tail, which are the
 *  parts a user recognises. The full value belongs in a title tooltip
 *  or behind a copy action. */
export function middleTruncate(value: string, max = 42): string {
  if (value.length <= max) return value
  const keep = max - 1
  const head = Math.ceil(keep / 2)
  const tail = Math.floor(keep / 2)
  return `${value.slice(0, head)}…${value.slice(value.length - tail)}`
}

/** The one status taxonomy (UX redesign): every status word the app
 *  shows maps to the same Badge variant + plain label, so a failed run
 *  and a failed schedule read identically everywhere. */
export type StatusVariant = "success" | "error" | "warning" | "info" | "neutral"

export function runStatusVariant(status: string | undefined | null): StatusVariant {
  const v = (status ?? "").toLowerCase()
  if (v === "failed" || v === "error" || v === "failure") return "error"
  if (v === "completed" || v === "complete" || v === "success" || v === "succeeded" || v === "ok") return "success"
  if (v === "running" || v === "in_progress" || v === "in-progress" || v === "active") return "info"
  if (v === "cancelled" || v === "canceled" || v === "stopped" || v === "skipped") return "warning"
  return "neutral"
}

export function statusLabel(status: string | undefined | null): string {
  const v = (status ?? "").trim().replace(/_/g, " ")
  if (!v) return "Unknown"
  return v.charAt(0).toUpperCase() + v.slice(1)
}

/** Schedule cadence in words, for rows and the form's preset select. */
export function cadenceLabel(repeatMinutes: number | undefined | null): string {
  const m = repeatMinutes ?? 0
  if (m <= 0) return "Runs once"
  if (m === 60) return "Hourly"
  if (m === 1440) return "Daily"
  if (m === 10080) return "Weekly"
  if (m % 1440 === 0) return `Every ${m / 1440} days`
  if (m % 60 === 0) return `Every ${m / 60} hours`
  return `Every ${m} minutes`
}
