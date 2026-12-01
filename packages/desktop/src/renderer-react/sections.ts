import {
  Bot, Brain, CalendarClock, ClipboardList, Cpu, FolderTree, GitCompareArrows, Globe, History,
  Send, Settings, Sparkles, SquareTerminal, type LucideIcon,
} from "lucide-react"
import type { SectionId } from "./store"

export type SectionDef = { id: SectionId; label: string; icon: LucideIcon }
export type SectionGroup = { title: string; sections: SectionDef[] }

const def = (id: SectionId, label: string, icon: LucideIcon): SectionDef => ({ id, label, icon })

/** Sidebar grouping (UX redesign): the 13 destinations grouped by the
 *  job they serve, instead of one flat list duplicated across a rail,
 *  a sidebar and the palette. Settings is pinned separately (shell
 *  footer), not a group member. */
export const SECTION_GROUPS: SectionGroup[] = [
  {
    title: "Work",
    sections: [
      def("agents", "Agents", Bot),
      def("workspace", "Workspace", FolderTree),
      def("review", "Review", GitCompareArrows),
      def("terminal", "Terminal", SquareTerminal),
    ],
  },
  {
    title: "Automate",
    sections: [
      def("runs", "Runs", History),
      def("scheduled", "Scheduled", CalendarClock),
    ],
  },
  {
    title: "Agent",
    sections: [
      def("skills", "Extensions", Sparkles),
      def("memory", "Memory", Brain),
      def("plans", "Plans", ClipboardList),
      def("runtime", "Runtime", Cpu),
    ],
  },
  {
    title: "Connect",
    sections: [
      def("browser-agent", "Browser", Globe),
      def("telegram", "Telegram", Send),
    ],
  },
]

export const SETTINGS_SECTION: SectionDef = def("settings", "Settings", Settings)

/** Flat list (palette, lookups) — every destination, Settings included. */
export const SECTIONS: SectionDef[] = [...SECTION_GROUPS.flatMap((g) => g.sections), SETTINGS_SECTION]
