/**
 * Pure helpers for the React Telegram panel — ported faithfully from
 * the classic Solid renderer's views/TelegramConnectionPanel.tsx and
 * renderer/telegram-secret.ts. Framework binding lives in panels.tsx.
 */
import type { TelegramStatus } from "../preload/index.ts"

export type TelegramPhase = "setup" | "saved" | "ready" | "live" | "cooling" | "error"

export const telegramPhase = (status: TelegramStatus): TelegramPhase => {
  const coolOff = status.coolOffMs || 0
  if (coolOff > 0) return "cooling"
  if (!status.hasToken) return "setup"
  if (status.error && !status.connected) return "error"
  if (status.connected && status.polling) return "live"
  if (status.connected) return "ready"
  return "saved"
}

export const telegramPhaseLabel = (status: TelegramStatus): string => {
  const phase = telegramPhase(status)
  if (phase === "live") return "Polling live"
  if (phase === "ready") return "Token verified"
  if (phase === "saved") return "Token saved · not polling"
  if (phase === "cooling") return `Cooling off ${Math.ceil((status.coolOffMs || 0) / 1000)}s`
  if (phase === "error") return "Connection error"
  return "Not connected"
}

export const formatSeen = (at?: number): string => {
  if (!at) return "Never seen"
  return new Date(at).toLocaleString()
}

/** After Connect is submitted, the renderer input must forget the BotFather secret. */
export const rendererTokenAfterSubmit = (): string => ""
