import { useEffect, useMemo, useRef, useState } from "react"
import { VStack } from "@astryxdesign/core/VStack"
import { Text } from "@astryxdesign/core/Text"
import { SECTIONS } from "./sections"
import { useShell, type ThemeMode } from "./store"

type Action = { id: string; label: string; hint?: string; run: () => void }

export function CommandPalette() {
  const open = useShell((s) => s.paletteOpen)
  const setOpen = useShell((s) => s.setPaletteOpen)
  const setSection = useShell((s) => s.setSection)
  const setThemeMode = useShell((s) => s.setThemeMode)
  const [query, setQuery] = useState("")
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setQuery("")
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open ])

  const actions = useMemo<Action[]>(() => {
    const nav: Action[] = SECTIONS.map((s) => ({
      id: `nav-${s.id}`,
      label: `Go to ${s.label}`,
      hint: s.phase,
      run: () => setSection(s.id),
    }))
    const themes: Action[] = (["system", "light", "dark"] as ThemeMode[]).map((m) => ({
      id: `theme-${m}`,
      label: `Theme: ${m}`,
      run: () => setThemeMode(m),
    }))
    return [...nav, ...themes]
  }, [setSection, setThemeMode])

  const filtered = actions.filter((a) => a.label.toLowerCase().includes(query.toLowerCase()))
  if (!open) return null

  return (
    <div className="palette-backdrop" onClick={() => setOpen(false)}>
      <div className="palette" role="dialog" aria-label="Command palette" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="palette-input"
          placeholder="Type a command or section…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false)
            if (e.key === "Enter" && filtered[0]) {
              filtered[0].run()
              setOpen(false)
            }
          }}
        />
        <VStack gap={0}>
          {filtered.slice(0, 12).map((a) => (
            <button key={a.id} className="palette-item" onClick={() => { a.run(); setOpen(false) }}>
              <Text>{a.label}</Text>
              {a.hint ? <Text type="supporting">{a.hint}</Text> : null}
            </button>
          ))}
          {filtered.length === 0 ? <Text type="supporting">No matches</Text> : null}
        </VStack>
      </div>
    </div>
  )
}
