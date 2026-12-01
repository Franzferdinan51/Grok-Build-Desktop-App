import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, realpathSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { resolveRuntimePackageDir } from "./resolve-runtime-dep.mjs"

function writePkg(dir, name) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name, version: "1.0.0", main: "index.js" }))
  writeFileSync(join(dir, "index.js"), "module.exports = {}\n")
}

// Builds a pnpm-style isolated layout in a temp dir:
//   app/package.json                      (the resolving package)
//   store/playwright@x/node_modules/playwright        (direct dep, symlinked into app)
//   store/playwright@x/node_modules/playwright-core   (transitive dep, NOT in app/node_modules)
//   store/node-pty@x/node_modules/node-pty            (direct dep, symlinked into app)
function makeFixture() {
  const base = mkdtempSync(join(tmpdir(), "gbd-resolve-test-"))
  const app = join(base, "app")
  writePkg(app, "@grok-build/desktop")
  const pwDir = join(base, "store", "playwright@1", "node_modules", "playwright")
  const pwCoreDir = join(base, "store", "playwright-core@1", "node_modules", "playwright-core")
  const ptyDir = join(base, "store", "node-pty@1", "node_modules", "node-pty")
  writePkg(pwDir, "playwright")
  writePkg(pwCoreDir, "playwright-core")
  writePkg(ptyDir, "node-pty")
  // playwright's own node_modules carries its playwright-core dependency.
  symlinkSync(pwCoreDir, join(dirname(pwDir), "playwright-core"), "dir")
  // app/node_modules links only the direct deps.
  mkdirSync(join(app, "node_modules"), { recursive: true })
  symlinkSync(pwDir, join(app, "node_modules", "playwright"), "dir")
  symlinkSync(ptyDir, join(app, "node_modules", "node-pty"), "dir")
  return { base, app, pwDir, pwCoreDir, ptyDir }
}

test("resolves a direct dependency", () => {
  const { base, app, ptyDir } = makeFixture()
  try {
    assert.equal(resolveRuntimePackageDir("node-pty", app), realpathSync(ptyDir))
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test("resolves a transitive dependency through its anchor package", () => {
  const { base, app, pwCoreDir } = makeFixture()
  try {
    // playwright-core is not under app/node_modules; only reachable
    // through playwright. This is the layout that broke install:mac.
    assert.equal(resolveRuntimePackageDir("playwright-core", app), realpathSync(pwCoreDir))
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test("throws a clear error for a missing package", () => {
  const { base, app } = makeFixture()
  try {
    assert.throws(() => resolveRuntimePackageDir("not-installed", app), /Cannot locate the "not-installed" package/)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})
