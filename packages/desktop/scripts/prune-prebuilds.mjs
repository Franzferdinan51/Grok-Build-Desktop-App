// prune-prebuilds.mjs — resource diet R1 (docs/CHAT-COMPETITOR-TEARDOWN.md).
//
// node-pty ships prebuilt binaries for every platform it supports.
// Copied wholesale into the app bundle, that is ~58 MB of win32
// prebuilds inside a macOS install (and darwin prebuilds inside a
// Windows one) — the app only ever loads the host platform's.
// package-local.mjs prunes the copied package with this helper;
// electron-builder builds get the same treatment in the config's
// afterPack hook.

import { existsSync, readdirSync, rmSync } from "node:fs"
import { join } from "node:path"

/**
 * Given the entries of a node-pty `prebuilds/` directory (names like
 * "darwin-arm64", "win32-x64"), return every entry that is NOT the
 * host's own "<platform>-<arch>". Pure — unit-tested.
 */
export function prebuildDirsToPrune(entries, platform, arch) {
  const keep = `${platform}-${arch}`
  return entries.filter((entry) => entry !== keep)
}

/**
 * Remove foreign-platform prebuilds from a copied node-pty package
 * directory. Returns the removed directory names; a no-op (returns
 * []) when the package has no prebuilds directory.
 */
export function pruneNodePtyPrebuilds(nodePtyDir, platform = process.platform, arch = process.arch) {
  const prebuilds = join(nodePtyDir, "prebuilds")
  if (!existsSync(prebuilds)) return []
  const removed = prebuildDirsToPrune(readdirSync(prebuilds), platform, arch)
  for (const dir of removed) {
    rmSync(join(prebuilds, dir), { recursive: true, force: true })
  }
  return removed
}
