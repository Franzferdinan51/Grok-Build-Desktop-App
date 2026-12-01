/**
 * SystemOne pin writer — the write counterpart to systemone-status.ts.
 *
 * Persists the two user pins in ~/.grok-local/config.toml [systemone]:
 *   - thinking        — "auto" (SystemOne routes the effort per task) or a
 *                       pinned level: off | low | medium | high | xhigh | ultra
 *   - model_selection — "pinned" (the session uses the model the user picked)
 *                       or "auto" (SystemOne may pick per task; advisory —
 *                       grok-local never loads/unloads models for it)
 *
 * Vocabularies are grok-local's own, verified against its source:
 *   - xai-grok-systemone route.rs ThinkingMode / ModelSelection::parse and
 *     config.rs ENV_THINKING / ENV_MODEL_SELECTION docs
 *     (off|low|medium|high|xhigh|ultra|auto; auto|pinned — grok-local's
 *     parser also accepts "manual" as a read alias for pinned, but the
 *     canonical written values are pinned|auto, matching @grok-build/types
 *     ModelSelectionMode / ThinkingLevel).
 *   - Defaults stay thinking="auto", model_selection="pinned". This module
 *     only writes values the caller explicitly passes; it never changes a
 *     default and never invents a value.
 *
 * Guarantees:
 *   - Surgical: only the two value tokens inside [systemone] are rewritten.
 *     Everything else — comments, other sections, key order, spacing,
 *     trailing comments on the edited lines — is preserved byte-for-byte.
 *   - A missing key is inserted after the section's last content line; a
 *     missing [systemone] section is appended at the end of the file.
 *   - Writes are atomic (temp file in the same directory + rename) and the
 *     file is re-read afterwards to confirm the persisted values.
 *   - Config write ONLY: nothing here calls the shim, restarts grok-local,
 *     or touches any model. grok-local reads [systemone] through
 *     SystemOneConfig::load() when a run/session starts (headless and pager
 *     entry points), so a pin change takes effect on the next grok-local
 *     run/session — not live in an already-running session, and the shim
 *     itself never reads these pins (it only receives route requests).
 */

import { readFile, rename, writeFile } from "fs/promises"
import { homedir } from "os"
import { dirname, join } from "path"

export const MODEL_SELECTIONS = ["pinned", "auto"] as const
export type ModelSelection = (typeof MODEL_SELECTIONS)[number]

export const THINKING_LEVELS = ["off", "low", "medium", "high", "xhigh", "ultra", "auto"] as const
export type ThinkingLevel = (typeof THINKING_LEVELS)[number]

export type SystemOnePinsPatch = {
  thinking?: string
  modelSelection?: string
}

export type SystemOnePins = {
  thinking: ThinkingLevel
  modelSelection: ModelSelection
}

const DEFAULT_THINKING: ThinkingLevel = "auto"
const DEFAULT_MODEL_SELECTION: ModelSelection = "pinned"

function validatePatch(patch: SystemOnePinsPatch): { thinking?: ThinkingLevel; modelSelection?: ModelSelection } {
  if (typeof patch !== "object" || patch === null) throw new Error("SystemOne pins patch must be an object")
  const out: { thinking?: ThinkingLevel; modelSelection?: ModelSelection } = {}
  if (patch.thinking !== undefined) {
    if (typeof patch.thinking !== "string" || !(THINKING_LEVELS as readonly string[]).includes(patch.thinking)) {
      throw new Error(`Invalid thinking "${String(patch.thinking)}": expected one of ${THINKING_LEVELS.join(" | ")}`)
    }
    out.thinking = patch.thinking as ThinkingLevel
  }
  if (patch.modelSelection !== undefined) {
    if (typeof patch.modelSelection !== "string" || !(MODEL_SELECTIONS as readonly string[]).includes(patch.modelSelection)) {
      throw new Error(`Invalid model_selection "${String(patch.modelSelection)}": expected one of ${MODEL_SELECTIONS.join(" | ")}`)
    }
    out.modelSelection = patch.modelSelection as ModelSelection
  }
  return out
}

type SectionSpan = { bodyStart: number; bodyEnd: number }

function findSection(toml: string): SectionSpan | null {
  const header = /^[ \t]*\[systemone\][ \t]*(?:#.*)?\r?$/m.exec(toml)
  if (!header) return null
  // A "[[systemone]]" array-of-tables header is not the [systemone] table.
  const lineStart = toml.lastIndexOf("\n", header.index) + 1
  if (toml.startsWith("[[", lineStart)) return null
  const bodyStart = header.index + header[0].length + (toml[header.index + header[0].length] === "\n" ? 1 : 0)
  const rest = toml.slice(bodyStart)
  const next = /^[ \t]*\[/m.exec(rest)
  return { bodyStart, bodyEnd: next ? bodyStart + next.index : toml.length }
}

function keyLineRegex(key: string): RegExp {
  return new RegExp(`^\\s*${key}\\s*=`)
}

function readKey(body: string, key: string): string | undefined {
  for (const line of body.split("\n")) {
    if (/^\s*#/.test(line)) continue
    if (keyLineRegex(key).test(line)) return line.match(/=\s*"([^"]*)"/)?.[1]
  }
  return undefined
}

/** Read the two pins out of a config.toml string (defaults applied). */
export function parseSystemOnePins(toml: string): SystemOnePins {
  const section = findSection(toml)
  if (!section) return { thinking: DEFAULT_THINKING, modelSelection: DEFAULT_MODEL_SELECTION }
  const body = toml.slice(section.bodyStart, section.bodyEnd)
  const thinking = readKey(body, "thinking")
  const modelSelection = readKey(body, "model_selection")
  return {
    thinking: thinking && (THINKING_LEVELS as readonly string[]).includes(thinking) ? (thinking as ThinkingLevel) : DEFAULT_THINKING,
    modelSelection:
      modelSelection && (MODEL_SELECTIONS as readonly string[]).includes(modelSelection)
        ? (modelSelection as ModelSelection)
        : DEFAULT_MODEL_SELECTION,
  }
}

/** Replace only the value token of `key = "..."` on its line, preserving the rest. */
function replaceValueOnLine(line: string, key: string, value: string): string {
  const re = new RegExp(`^(\\s*${key}\\s*=\\s*)("(?:[^"\\\\]|\\\\.)*"|'[^']*'|\\S+)`)
  return line.replace(re, `$1"${value}"`)
}

/**
 * Pure writer: config.toml string in, new string out. Only the thinking /
 * model_selection value tokens inside [systemone] change; every other byte
 * is preserved. Missing keys are inserted after the section's last content
 * line; a missing [systemone] section is appended at the end of the file.
 */
export function applySystemOnePins(toml: string, patch: SystemOnePinsPatch): string {
  const valid = validatePatch(patch)
  const entries: [string, string][] = []
  if (valid.thinking !== undefined) entries.push(["thinking", valid.thinking])
  if (valid.modelSelection !== undefined) entries.push(["model_selection", valid.modelSelection])
  if (entries.length === 0) return toml

  const eol = toml.includes("\r\n") ? "\r\n" : "\n"
  const section = findSection(toml)

  if (!section) {
    let out = toml
    if (out.length > 0 && !out.endsWith("\n")) out += eol
    out += `[systemone]${eol}`
    for (const [key, value] of entries) out += `${key} = "${value}"${eol}`
    return out
  }

  let body = toml.slice(section.bodyStart, section.bodyEnd)
  const missing: [string, string][] = []
  for (const [key, value] of entries) {
    const lines = body.split(/(?<=\n)/)
    let replaced = false
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*#/.test(lines[i])) continue
      if (keyLineRegex(key).test(lines[i])) {
        lines[i] = replaceValueOnLine(lines[i], key, value)
        replaced = true
        break
      }
    }
    body = lines.join("")
    if (!replaced) missing.push([key, value])
  }

  if (missing.length > 0) {
    const lines = body.split(/(?<=\n)/)
    let lastContent = -1
    for (let i = 0; i < lines.length; i++) if (lines[i].trim().length > 0) lastContent = i
    const insertion = missing.map(([key, value]) => `${key} = "${value}"${eol}`).join("")
    if (lastContent === -1) {
      body = insertion + body
    } else {
      let prefix = lines.slice(0, lastContent + 1).join("")
      if (!prefix.endsWith("\n")) prefix += eol
      body = prefix + insertion + lines.slice(lastContent + 1).join("")
    }
  }

  return toml.slice(0, section.bodyStart) + body + toml.slice(section.bodyEnd)
}

export function systemOneConfigPath(): string {
  return join(homedir(), ".grok-local", "config.toml")
}

/**
 * Validate + persist a pin patch to ~/.grok-local/config.toml (or an
 * explicit path, for tests/tools). Atomic temp-file + rename, then a
 * re-read confirms the values on disk. Returns the confirmed pins.
 * Throws on an invalid value or an IO/confirmation failure — nothing is
 * written for an invalid patch.
 */
export async function setSystemOnePins(patch: SystemOnePinsPatch, configPath: string = systemOneConfigPath()): Promise<SystemOnePins> {
  const valid = validatePatch(patch)
  let current = ""
  try {
    current = await readFile(configPath, "utf8")
  } catch {
    current = ""
  }
  const next = applySystemOnePins(current, valid)
  if (next !== current) {
    const tmp = join(dirname(configPath), `.config.toml.systemone-${process.pid}.tmp`)
    await writeFile(tmp, next, "utf8")
    await rename(tmp, configPath)
  }
  const confirmed = parseSystemOnePins(await readFile(configPath, "utf8"))
  if (valid.thinking !== undefined && confirmed.thinking !== valid.thinking) {
    throw new Error(`SystemOne pin write did not persist: thinking is "${confirmed.thinking}", expected "${valid.thinking}"`)
  }
  if (valid.modelSelection !== undefined && confirmed.modelSelection !== valid.modelSelection) {
    throw new Error(`SystemOne pin write did not persist: model_selection is "${confirmed.modelSelection}", expected "${valid.modelSelection}"`)
  }
  return confirmed
}
