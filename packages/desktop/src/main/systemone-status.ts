/**
 * SystemOne/D1 status for the desktop UI.
 *
 * This reader stays read-only; the pin write path lives in
 * systemone-config.ts (setSystemOnePins, IPC systemone:set-pins).
 * Sources:
 *   - ~/.grok-local/config.toml [systemone] — thinking, model_selection, shim_port
 *   - SystemOne shim http://127.0.0.1:<port>/healthz — liveness
 *   - ~/.grok-local/systemone-last-route.json — last decision evidence, if present
 *
 * The D1 decision pair (d1-2b / d1-omni-2b) is a grok-local code constant
 * (xai-grok-systemone route.rs DEFAULT_DECISION_MODEL / DEFAULT_FAST_MODEL);
 * the shim's /healthz reports its GLiClass fallback model, not the pair.
 * Nothing here calls the shim's decision endpoints or any model.
 */

import { existsSync } from "fs"
import { readFile } from "fs/promises"
import { homedir } from "os"
import { join } from "path"

export type SystemOneStatus = {
  shimHealthy: boolean
  shimUrl: string
  decisionModel: string
  fastModel: string
  modelSelection: string
  thinking: string
  lastDecision: unknown
}

const DECISION_MODEL = "d1-2b"
const FAST_MODEL = "d1-omni-2b"

function tomlSection(toml: string, name: string): string {
  const parts = toml.split(/^\[/m)
  return parts.find((part) => part.startsWith(`${name}]`)) ?? ""
}

function tomlString(section: string, key: string): string | undefined {
  return section.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`, "m"))?.[1]
}

export async function systemOneStatus(): Promise<SystemOneStatus> {
  const home = join(homedir(), ".grok-local")
  let thinking = "auto"
  let modelSelection = "pinned"
  let port = 8766
  try {
    const section = tomlSection(await readFile(join(home, "config.toml"), "utf8"), "systemone")
    thinking = tomlString(section, "thinking") ?? thinking
    modelSelection = tomlString(section, "model_selection") ?? modelSelection
    const portMatch = section.match(/^shim_port\s*=\s*(\d+)/m)
    if (portMatch) port = Number(portMatch[1])
  } catch { /* defaults stand */ }

  const shimUrl = `http://127.0.0.1:${port}`
  let shimHealthy = false
  try {
    const res = await fetch(`${shimUrl}/healthz`, { signal: AbortSignal.timeout(2_500) })
    shimHealthy = res.ok
  } catch { shimHealthy = false }

  let lastDecision: unknown = null
  const lastRoutePath = join(home, "systemone-last-route.json")
  if (existsSync(lastRoutePath)) {
    try { lastDecision = JSON.parse(await readFile(lastRoutePath, "utf8")) } catch { lastDecision = null }
  }

  return { shimHealthy, shimUrl, decisionModel: DECISION_MODEL, fastModel: FAST_MODEL, modelSelection, thinking, lastDecision }
}
