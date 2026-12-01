/**
 * renderer-react/main.tsx — React 19 renderer entry point (modernization).
 *
 * Parallel to the SolidJS renderer (src/renderer). This is the DEFAULT
 * renderer since the Phase 9 flip (2026-11-30); the classic Solid UI stays
 * reachable with GROK_DESKTOP_UI=classic (see main/window-factory.ts
 * loadRenderer). Built
 * with electron.vite.react.config.ts (`pnpm dev:react` / `pnpm build:react`).
 */
import "@astryxdesign/core/reset.css"
import "@astryxdesign/core/astryx.css"

import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import { installGatewayApi } from "./gateway-api"
import "./globals.css"

installGatewayApi()

const root = document.getElementById("root")
if (!root) throw new Error("#root element not found")

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
