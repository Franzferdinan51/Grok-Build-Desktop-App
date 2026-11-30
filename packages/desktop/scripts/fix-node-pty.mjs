/**
 * fix-node-pty.mjs — pnpm installs node-pty's prebuilt spawn-helper without
 * the executable bit, which makes pty.spawn fail with "posix_spawnp failed"
 * on macOS. Restore +x on every platform spawn-helper after install.
 * Safe to run anywhere: missing node-pty is a no-op.
 */
import { chmodSync, existsSync, readdirSync } from "fs"
import { createRequire } from "module"
import { dirname, join } from "path"

try {
  const require = createRequire(import.meta.url)
  const pkgJson = require.resolve("node-pty/package.json")
  const prebuilds = join(dirname(pkgJson), "prebuilds")
  if (existsSync(prebuilds)) {
    for (const platform of readdirSync(prebuilds)) {
      const helper = join(prebuilds, platform, "spawn-helper")
      if (existsSync(helper)) chmodSync(helper, 0o755)
    }
  }
} catch {
  // node-pty not installed — nothing to fix.
}
