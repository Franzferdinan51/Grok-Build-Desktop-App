/**
 * electron-builder.config.ts — Electron app packaging configuration
 */

import type { Configuration } from "electron-builder"
import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, rmSync } from "node:fs"
import { join } from "node:path"

const config: Configuration = {
  appId: "ai.grokbuild.desktop",
  productName: "Grok Build Desktop",
  copyright: "Copyright 2026 Grok Build Desktop",
  directories: {
    output: "dist",
    buildResources: "resources",
  },
  files: [
    "out/**/*",
    "!out/**/*.map",
  ],
  // node-pty is native: its prebuilt binaries (incl. the spawn-helper) must
  // live outside the asar or the packaged terminal cannot spawn a shell.
  asarUnpack: ["**/node_modules/node-pty/**"],
  extraResources: [
    { from: "resources/grok-skills", to: "grok-skills" },
    { from: "resources/icon.png", to: "icon.png" },
  ],
  extraMetadata: {
    main: "out/main/index.js",
  },
  publish: {
    provider: "github",
    owner: "Franzferdinan51",
    repo: "Grok-Build-Desktop-App",
    releaseType: "draft",
  },
  afterPack: async (context) => {
    if (context.electronPlatformName === "darwin") execFileSync("xattr", ["-cr", context.appOutDir])
    // Resource diet R1 (mirrors scripts/prune-prebuilds.mjs on the
    // package-local route): node-pty ships prebuilds for every
    // platform (~58 MB of foreign binaries per install); keep only
    // the one this build targets. Guarded — a layout surprise makes
    // this a no-op, never a failed package.
    const archName = context.arch === 3 ? "arm64" : context.arch === 1 ? "x64" : null
    if (archName) {
      const resourcesDir = context.electronPlatformName === "darwin"
        ? join(context.appOutDir, `${context.packager.appInfo.productName}.app`, "Contents", "Resources")
        : join(context.appOutDir, "resources")
      const prebuilds = join(resourcesDir, "app.asar.unpacked", "node_modules", "node-pty", "prebuilds")
      if (existsSync(prebuilds)) {
        const keep = `${context.electronPlatformName}-${archName}`
        for (const entry of readdirSync(prebuilds)) {
          if (entry !== keep) rmSync(join(prebuilds, entry), { recursive: true, force: true })
        }
      }
    }
  },
  mac: {
    icon: "icon.icns",
    category: "public.app-category.developer-tools",
    target: ["dmg", "zip"],
    artifactName: "${productName}-${version}-mac.${ext}",
    // electron-updater requires a signed macOS application. Tagged publishing
    // sets this flag so CI fails instead of shipping a non-updatable Mac build.
    // Ordinary local/manual package builds may remain unsigned for development.
    forceCodeSigning: process.env.GROK_DESKTOP_REQUIRE_SIGNING === "1",
  },
  win: {
    icon: "icon.png",
    target: ["nsis"],
    artifactName: "${productName}-${version}-win.${ext}",
  },
  linux: {
    icon: "icon.png",
    target: ["AppImage"],
    category: "Development",
    artifactName: "${productName}-${version}-linux.${ext}",
  },
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
  },
}

export default config
