/**
 * renderer-react/App.tsx — React shell root (Phase 1).
 * Theme mode is shell state (persisted via the store IPC); the full
 * Agents Window replaces the Agents panel in Phase 2.
 */
import { Theme } from "@astryxdesign/core/theme"
import { themes, defaultThemeSlug } from "../astryx-themes"
import { AppShell } from "./AppShell"
import { ErrorBoundary } from "./ErrorBoundary"
import { useShell } from "./store"

export function App() {
  const themeMode = useShell((s) => s.themeMode)
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={themeMode}>
      <ErrorBoundary>
        <AppShell />
      </ErrorBoundary>
    </Theme>
  )
}
