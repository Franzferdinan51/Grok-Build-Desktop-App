/**
 * Grok Build runtime discovery for the Electron target.
 *
 * Adapted from the tested candidate/probe pattern in Hermes Desktop's Electron
 * backend resolver. Unlike Hermes, every accepted candidate runs Grok Build's
 * documented CLI directly; there is no hidden secondary agent runtime.
 */

import { execFile } from "child_process"
import { existsSync } from "fs"
import { homedir } from "os"
import { join } from "path"
import { promisify } from "util"

const execute = promisify(execFile)
const PROBE_TIMEOUT_MS = 5_000

export type GrokBuildCandidate = {
  command: string
  source: "GROK_LOCAL_PATH" | "GROK_BUILD_PATH" | "PATH" | "COMMON_LOCATION"
}

export type ResolvedGrokBuild =
  | { available: true; command: string; source: GrokBuildCandidate["source"]; version?: string }
  | { available: false; command: string; error: string }

export function grokBuildCandidates(environment: NodeJS.ProcessEnv = process.env): GrokBuildCandidate[] {
  // grok-local is the only supported CLI (offline-first fork). GROK_LOCAL_PATH
  // is the primary override; GROK_BUILD_PATH remains as a legacy alias.
  // A GUI-launched Electron app does not inherit the shell's PATH, so common
  // locations are probed before the PATH candidate.
  const localExplicit = environment.GROK_LOCAL_PATH?.trim()
  const legacyExplicit = environment.GROK_BUILD_PATH?.trim()
  const candidates: GrokBuildCandidate[] = []
  if (localExplicit && localExplicit !== "grok-local") candidates.push({ command: localExplicit, source: "GROK_LOCAL_PATH" })
  if (legacyExplicit && legacyExplicit !== "grok" && legacyExplicit !== "grok-local") candidates.push({ command: legacyExplicit, source: "GROK_BUILD_PATH" })
  for (const command of [
    join(homedir(), ".local", "bin", "grok-local"),
    "/opt/homebrew/bin/grok-local",
    "/usr/local/bin/grok-local",
  ]) {
    if (existsSync(command) && !candidates.some((candidate) => candidate.command === command)) candidates.push({ command, source: "COMMON_LOCATION" })
  }
  candidates.push({ command: "grok-local", source: "PATH" })
  return candidates
}

export async function probeGrokBuild(candidate: GrokBuildCandidate): Promise<ResolvedGrokBuild> {
  if (candidate.command.includes("/") && !existsSync(candidate.command)) {
    return { available: false, command: candidate.command, error: `Grok Build was not found at ${candidate.command}` }
  }

  try {
    const { stdout, stderr } = await execute(candidate.command, ["--version"], {
      timeout: PROBE_TIMEOUT_MS,
      windowsHide: true,
    })
    return {
      available: true,
      command: candidate.command,
      source: candidate.source,
      version: `${stdout}${stderr}`.trim() || undefined,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      available: false,
      command: candidate.command,
      error: candidate.source === "GROK_BUILD_PATH"
        ? `GROK_BUILD_PATH could not run Grok Build: ${message}`
        : "Install grok-local or set GROK_LOCAL_PATH.",
    }
  }
}

export async function resolveGrokBuild(environment: NodeJS.ProcessEnv = process.env): Promise<ResolvedGrokBuild> {
  const candidates = grokBuildCandidates(environment)
  for (const candidate of candidates) {
    const result = await probeGrokBuild(candidate)
    if (result.available) return result
  }
  const candidate = candidates[0]
  return { available: false, command: candidate.command, error: "Install grok-local or set GROK_LOCAL_PATH." }
}
