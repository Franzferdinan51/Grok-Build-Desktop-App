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
