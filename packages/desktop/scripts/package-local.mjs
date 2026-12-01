/**
 * Compile and package a local macOS .app without walking packages/desktop/dist.
 * electron-vite build hangs in this repo when dist/mac-arm64/*.app is present.
 */
import { createRequire } from "node:module"
import { build as viteBuild } from "vite"
import solid from "vite-plugin-solid"
import react from "@vitejs/plugin-react"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { dirname, join, resolve } from "node:path"
import { mkdirSync, rmSync, existsSync, cpSync, readFileSync, writeFileSync, renameSync, lstatSync, readdirSync, readlinkSync, realpathSync } from "node:fs"
import { resolveRuntimePackageDir } from "./resolve-runtime-dep.mjs"
import { pruneNodePtyPrebuilds } from "./prune-prebuilds.mjs"

/**
 * Fail loudly if any symlink inside the assembled bundle points outside it.
 * Node's cpSync canonicalizes symlink targets to absolute paths unless
 * `verbatimSymlinks: true` is passed — and because node_modules/electron is
 * itself a pnpm symlink, the framework symlinks (Versions/Current, the
 * framework binary, Resources) ended up pointing into the checkout's .pnpm
 * store. The installed app then loaded its framework from a different bundle
 * than its main executable, and every Electron Helper died at startup in
 * electron::fuses::IsLoadBrowserProcessSpecificV8SnapshotEnabled()
 * (EXC_BREAKPOINT, 2026-11-30). The bundle must be self-contained.
 */
function assertNoEscapingSymlinks(bundleRoot) {
  const bad = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const p = join(dir, entry)
      const st = lstatSync(p)
      if (st.isSymbolicLink()) {
        const resolved = realpathSync(p)
        if (resolved !== bundleRoot && !resolved.startsWith(bundleRoot + "/")) bad.push(`${p} -> ${readlinkSync(p)}`)
      } else if (st.isDirectory()) walk(p)
    }
  }
  walk(bundleRoot)
  if (bad.length) {
    throw new Error(`Assembled app has symlinks escaping the bundle (cpSync needs verbatimSymlinks):\n${bad.join("\n")}`)
  }
}


const require = createRequire(join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "package.json"))
const { build: esbuild } = require(require.resolve("esbuild", { paths: [dirname(require.resolve("vite"))] }))

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const repoRoot = resolve(root, "../..")
const outMain = join(root, "out/main/index.js")
const outPreload = join(root, "out/preload/index.js")
const outRenderer = join(root, "out/renderer")
const outRendererReact = join(root, "out/renderer-react")
const installDir = join(root, "dist-install")
const appName = "Grok Build Desktop.app"

console.log("Compiling main…")
await esbuild({
  absWorkingDir: root,
  entryPoints: [join(root, "src/main/index.ts")],
  outfile: outMain,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  sourcemap: false,
  // Bundle the pure-JS dependencies INTO the main bundle: the assembled
  // .app ships no node_modules for them (only out/ + package.json), so an
  // external electron-log/electron-updater/electron-window-state import is
  // a MODULE_NOT_FOUND at startup, which Electron surfaces as a modal
  // "JavaScript error in the main process" alert before any window exists.
  // Only electron (runtime-provided), the Playwright packages (large,
  // asset-driven) and node-pty (native) stay external; those three are
  // copied into the app below.
  external: ["electron", "playwright", "playwright-core", "chromium-bidi", "node-pty"],
  // tsconfig paths map electron-store to the type-only shim in
  // src/shims/electron-store.ts (so tsc skips the conf/type-fest type
  // graph), and esbuild honors tsconfig paths -- without this alias the
  // bundled main silently gets the no-op shim class and the packaged app
  // loses all store persistence (projects/schedules/settings read as
  // defaults, writes dropped). Alias to the real package entry so the
  // genuine electron-store + conf code is bundled, per the pure-JS rule
  // above. (The electron-vite configs instead list it in
  // rollupOptions.external; both paths must keep the shim out of runtime.)
  alias: { "electron-store": require.resolve("electron-store", { paths: [root] }) },
  // The bundle is ESM (format above + the installed app's package.json has
  // type:"module"), but src/main sources (e.g. window-factory.ts) use the
  // CommonJS globals __dirname/__filename. Define them from import.meta.url
  // so they resolve to out/main/ at runtime instead of throwing a
  // ReferenceError at startup. ESM bundle only — preload stays CJS.
  banner: {
    js: "import { fileURLToPath as __gbdFileURLToPath } from 'node:url'; import { dirname as __gbdDirname } from 'node:path'; import { createRequire as __gbdCreateRequire } from 'node:module'; const __filename = __gbdFileURLToPath(import.meta.url); const __dirname = __gbdDirname(__filename); const require = __gbdCreateRequire(import.meta.url);",
  },
  logLevel: "info",
})

console.log("Compiling preload…")
await esbuild({
  absWorkingDir: root,
  entryPoints: [join(root, "src/preload/index.ts")],
  outfile: outPreload,
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  sourcemap: false,
  packages: "external",
  external: ["electron"],
  logLevel: "info",
})

console.log("Compiling renderer…")
await viteBuild({
  root: join(root, "src/renderer"),
  configFile: false,
  logLevel: "info",
  plugins: [solid()],
  build: {
    outDir: outRenderer,
    emptyOutDir: true,
    rollupOptions: {
      input: join(root, "src/renderer/index.html"),
    },
  },
})

console.log("Compiling renderer-react…")
// React renderer (out/renderer-react) — loaded by main/window-factory.ts
// when GROK_DESKTOP_UI=react. Renderer-only vite build mirroring the
// renderer section of electron.vite.react.config.ts (the repo's
// build:react config); the esbuild main/preload steps above stay the
// source of truth for main/preload, so electron-vite is not run here —
// it would rebuild (and overwrite) main/preload without the ESM shim.
// The base tsconfig pins jsxImportSource to solid-js, so the React JSX
// transform must be set explicitly, exactly as that config does.
await viteBuild({
  root: join(root, "src/renderer-react"),
  configFile: false,
  logLevel: "info",
  // Relative asset URLs: window-factory loads this file with loadFile
  // (file://), where the default "/" base would point at the filesystem
  // root instead of out/renderer-react/assets.
  base: "./",
  plugins: [react()],
  esbuild: { jsx: "automatic", jsxImportSource: "react" },
  resolve: {
    alias: {
      "@renderer-react": join(root, "src/renderer-react"),
    },
  },
  build: {
    outDir: outRendererReact,
    emptyOutDir: true,
    rollupOptions: {
      input: join(root, "src/renderer-react/index.html"),
    },
  },
})

if (existsSync(installDir)) rmSync(installDir, { recursive: true, force: true })
mkdirSync(installDir, { recursive: true })

const electronApp = [
  join(root, "node_modules/electron/dist/Electron.app"),
  join(repoRoot, "node_modules/electron/dist/Electron.app"),
  join(repoRoot, "node_modules/.pnpm/electron@43.1.1/node_modules/electron/dist/Electron.app"),
].find((path) => existsSync(path))
if (!electronApp) {
  console.error("Electron.app not found. Run pnpm install from the repo root.")
  process.exit(1)
}

const builtApp = join(installDir, appName)
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
console.log(`Assembling unsigned ${appName} from Electron ${pkg.version}…`)
cpSync(electronApp, builtApp, { recursive: true, verbatimSymlinks: true })
renameSync(join(builtApp, "Contents/MacOS/Electron"), join(builtApp, "Contents/MacOS/Grok Build Desktop"))

const appDir = join(builtApp, "Contents/Resources/app")
mkdirSync(appDir, { recursive: true })
writeFileSync(join(appDir, "package.json"), `${JSON.stringify({
  name: pkg.name,
  version: pkg.version,
  type: pkg.type || "module",
  main: "out/main/index.js",
}, null, 2)}\n`)
cpSync(join(root, "out"), join(appDir, "out"), { recursive: true })

// The main bundle keeps playwright / playwright-core / node-pty external
// (see the esbuild call above), so ship those packages inside the app.
// Resolve each through the desktop package's own node_modules and copy
// dereferenced (pnpm store symlinks must not leak into the .app).
console.log("Copying external runtime packages (playwright, node-pty)\u2026")
const appNodeModules = join(appDir, "node_modules")
mkdirSync(appNodeModules, { recursive: true })
for (const dep of ["playwright", "playwright-core", "node-pty"]) {
  // playwright-core is a transitive dep (of playwright), not a direct dep
  // of this package — under pnpm's isolated layout a plain require.resolve
  // from here cannot find it. resolveRuntimePackageDir falls back through
  // the anchor package that carries it.
  cpSync(resolveRuntimePackageDir(dep, root), join(appNodeModules, dep), { recursive: true, dereference: true })
}

// Resource diet R1: node-pty ships prebuilds for every platform
// (~58 MB of win32 binaries in a macOS install); the app only ever
// loads the host's. Prune the rest from the copied package.
const prunedPrebuilds = pruneNodePtyPrebuilds(join(appNodeModules, "node-pty"))
if (prunedPrebuilds.length) console.log(`Pruned foreign node-pty prebuilds: ${prunedPrebuilds.join(", ")}`)


const resources = join(builtApp, "Contents/Resources")
if (existsSync(join(root, "resources/icon.icns"))) cpSync(join(root, "resources/icon.icns"), join(resources, "icon.icns"))
if (existsSync(join(root, "resources/icon.png"))) cpSync(join(root, "resources/icon.png"), join(resources, "icon.png"))
if (existsSync(join(root, "resources/grok-skills"))) cpSync(join(root, "resources/grok-skills"), join(resources, "grok-skills"), { recursive: true })

const plist = join(builtApp, "Contents/Info.plist")
const buddy = (command) => {
  const result = spawnSync("/usr/libexec/PlistBuddy", ["-c", command, plist], { encoding: "utf8" })
  if (result.status !== 0) console.warn(command, result.stderr || result.stdout)
}
buddy("Set :CFBundleName Grok Build Desktop")
buddy("Set :CFBundleDisplayName Grok Build Desktop")
buddy("Set :CFBundleExecutable Grok Build Desktop")
buddy("Set :CFBundleIdentifier ai.grokbuild.desktop")
buddy("Set :CFBundleIconFile icon.icns")
buddy(`Set :CFBundleShortVersionString ${pkg.version}`)
buddy(`Set :CFBundleVersion ${pkg.version}`)
buddy("Set :LSApplicationCategoryType public.app-category.developer-tools")

assertNoEscapingSymlinks(builtApp)

const applications = "/Applications/Grok Build Desktop.app"
console.log(`Installing to ${applications}`)
rmSync(applications, { recursive: true, force: true })
cpSync(builtApp, applications, { recursive: true, verbatimSymlinks: true })
spawnSync("xattr", ["-cr", applications], { stdio: "inherit" })

const distApp = join(root, "dist/mac-arm64", appName)
if (existsSync(dirname(distApp))) {
  console.log(`Replacing ${distApp}`)
  rmSync(distApp, { recursive: true, force: true })
  cpSync(builtApp, distApp, { recursive: true, verbatimSymlinks: true })
  spawnSync("xattr", ["-cr", distApp], { stdio: "inherit" })
}

console.log("Installed.")
console.log(applications)
