import { useMemo } from "react"
import { CommandPalette as AstryxCommandPalette } from "@astryxdesign/core/CommandPalette"
import { createStaticSource, type SearchableItem } from "@astryxdesign/core/Typeahead"
import { HStack } from "@astryxdesign/core/HStack"
import { Text } from "@astryxdesign/core/Text"
import { SECTIONS } from "./sections"
import { useShell, type ThemeMode } from "./store"

type PaletteAux = { group: string; icon: React.ReactNode }
type PaletteItem = SearchableItem<PaletteAux> & { run: () => void }

/**
 * ⌘K palette on the Astryx CommandPalette (UX redesign): grouped
 * results (Go to / Actions / Theme), no result cap silently dropping
 * destinations (the old hand-rolled list sliced at 12 and cut
 * Settings out entirely), and no developer bookkeeping as hints
 * (the old list badged every row with its migration "Phase N").
 */
export function CommandPalette() {
  const open = useShell((s) => s.paletteOpen)
  const setOpen = useShell((s) => s.setPaletteOpen)
  const setSection = useShell((s) => s.setSection)
  const setThemeMode = useShell((s) => s.setThemeMode)
  const requestNewChat = useShell((s) => s.requestNewChat)
  const requestSidebarToggle = useShell((s) => s.requestSidebarToggle)
  const requestSettingsTab = useShell((s) => s.requestSettingsTab)

  const items = useMemo<PaletteItem[]>(() => {
    const nav: PaletteItem[] = SECTIONS.map((s) => {
      const Icon = s.icon
      return {
        id: `nav-${s.id}`,
        label: s.label,
        auxiliaryData: { group: "Go to", icon: <Icon size={16} /> },
        run: () => setSection(s.id),
      }
    })
    const actions: PaletteItem[] = [
      {
        id: "action-new-chat",
        label: "New chat",
        auxiliaryData: { group: "Actions", icon: null },
        run: () => requestNewChat(),
      },
      {
        id: "action-health",
        label: "Check app health",
        auxiliaryData: { group: "Actions", icon: null },
        run: () => requestSettingsTab("health"),
      },
      {
        id: "action-toggle-sidebar",
        label: "Toggle sidebar",
        auxiliaryData: { group: "Actions", icon: null },
        run: () => requestSidebarToggle(),
      },
    ]
    const themes: PaletteItem[] = (["system", "light", "dark"] as ThemeMode[]).map((m) => ({
      id: `theme-${m}`,
      label: `Theme: ${m}`,
      auxiliaryData: { group: "Theme", icon: null },
      run: () => setThemeMode(m),
    }))
    return [...nav, ...actions, ...themes]
  }, [setSection, setThemeMode, requestNewChat, requestSidebarToggle, requestSettingsTab])

  const source = useMemo(
    () => createStaticSource(items, { keywords: (item) => [item.auxiliaryData?.group ?? ""] }),
    [items],
  )
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])

  if (!open) return null
  return (
    <AstryxCommandPalette
      isOpen={open}
      onOpenChange={setOpen}
      searchSource={source}
      label="Command palette"
      emptySearchText="No matches"
      onValueChange={(id) => {
        byId.get(id)?.run()
        setOpen(false)
      }}
      renderItem={(item) => (
        <HStack gap={2} align="center">
          {item.auxiliaryData?.icon}
          <Text>{item.label}</Text>
        </HStack>
      )}
    />
  )
}
