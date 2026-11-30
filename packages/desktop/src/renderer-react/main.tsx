/**
 * renderer-react/main.tsx — React 19 renderer entry point (modernization).
 *
 * Parallel to the SolidJS renderer (src/renderer). Selected at runtime with
 * GROK_DESKTOP_UI=react (see main/window-factory.ts loadRenderer) and built
 * with electron.vite.react.config.ts (`pnpm dev:react` / `pnpm build:react`).
 */
import "@astryxdesign/core/reset.css"
import "@astryxdesign/core/astryx.css"

import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { Theme } from "@astryxdesign/core/theme"
import { themes, defaultThemeSlug } from "../astryx-themes"
import { App } from "./App"
import "./globals.css"

const root = document.getElementById("root")
if (!root) throw new Error("#root element not found")

createRoot(root).render(
  <StrictMode>
    <Theme theme={themes[defaultThemeSlug]}>
      <App />
    </Theme>
  </StrictMode>,
)
