/**
 * Resolve the on-disk directory of a runtime package that the packaged
 * .app must ship (playwright, playwright-core, node-pty), starting from
 * the desktop package's own location.
 *
 * Why this exists: playwright-core is NOT a direct dependency of the
 * desktop package — it is a dependency of playwright. Under pnpm's
 * isolated node_modules layout, `require.resolve("playwright-core/
 * package.json", { paths: [desktopRoot] })` fails with MODULE_NOT_FOUND
 * even though the package is installed (as a sibling of playwright in
 * the .pnpm store). The first install:mac run after PR #29 died on
 * exactly that. Resolution therefore falls back, in order:
 *
 *   1. Direct resolution from the desktop package (direct deps).
 *   2. Resolution through an already-resolvable "anchor" package that
 *      depends on the target (playwright anchors playwright-core).
 *   3. Resolving the target's entry point the same ways and walking up
 *      to the package root (covers packages whose exports map does not
 *      expose ./package.json).
 */
import { createRequire } from "node:module"
import { dirname, join, parse } from "node:path"
import { existsSync, readFileSync } from "node:fs"

const ANCHORS = ["playwright", "playwright-core", "node-pty", "vite", "electron"]

function packageJsonNameMatches(dir, dep) {
  const pkgJson = join(dir, "package.json")
  if (!existsSync(pkgJson)) return false
  try {
    return JSON.parse(readFileSync(pkgJson, "utf8")).name === dep
  } catch {
    return false
  }
}

function walkUpToPackageRoot(startDir, dep) {
  let dir = startDir
  const { root } = parse(dir)
  for (;;) {
    if (packageJsonNameMatches(dir, dep)) return dir
    if (dir === root) return null
    dir = dirname(dir)
  }
}

/**
 * @param {string} dep package name, e.g. "playwright-core"
 * @param {string} fromDir directory of the package doing the resolving
 *   (the desktop package root)
 * @returns {string} absolute directory containing the dep's package.json
 */
export function resolveRuntimePackageDir(dep, fromDir) {
  const fromRequire = createRequire(join(fromDir, "package.json"))

  // 1. Direct: dep is a direct dependency of the resolving package.
  try {
    return dirname(fromRequire.resolve(`${dep}/package.json`))
  } catch { /* not a direct dep — fall through */ }

  // Candidate resolvers: ours, plus one per anchor package we can find.
  const resolvers = [fromRequire]
  for (const anchor of ANCHORS) {
    if (anchor === dep) continue
    try {
      resolvers.push(createRequire(fromRequire.resolve(`${anchor}/package.json`)))
    } catch { /* anchor not installed here — skip */ }
  }

  // 2. Through an anchor that depends on the target.
  for (const resolver of resolvers.slice(1)) {
    try {
      return dirname(resolver.resolve(`${dep}/package.json`))
    } catch { /* anchor doesn't carry it — keep looking */ }
  }

  // 3. Entry-point resolution + walk up to the package root.
  for (const resolver of resolvers) {
    try {
      const entry = resolver.resolve(dep)
      const found = walkUpToPackageRoot(dirname(entry), dep)
      if (found) return found
    } catch { /* not resolvable this way either */ }
  }

  throw new Error(
    `Cannot locate the "${dep}" package from ${fromDir}. ` +
    `It is required inside the packaged .app. Run pnpm install from the repo root.`,
  )
}
