import {
  Bot, Brain, CalendarClock, ClipboardList, Cpu, FolderTree, GitCompareArrows, Globe, History,
  Send, Settings, Sparkles, SquareTerminal, type LucideIcon,
} from "lucide-react"
import type { SectionId } from "./store"

export type SectionDef = { id: SectionId; label: string; icon: LucideIcon; phase: string }

export const SECTIONS: SectionDef[] = [
  { id: "agents", label: "Agents", icon: Bot, phase: "Phase 2" },
  { id: "workspace", label: "Workspace", icon: FolderTree, phase: "Phase 3" },
  { id: "terminal", label: "Terminal", icon: SquareTerminal, phase: "Phase 3" },
  { id: "runs", label: "Runs", icon: History, phase: "Phase 4" },
  { id: "review", label: "Review", icon: GitCompareArrows, phase: "Phase 3" },
  { id: "skills", label: "Extensions", icon: Sparkles, phase: "Phase 4" },
  { id: "scheduled", label: "Scheduled", icon: CalendarClock, phase: "Phase 4" },
  { id: "runtime", label: "Runtime", icon: Cpu, phase: "Phase 4" },
  { id: "telegram", label: "Agent", icon: Send, phase: "Phase 4" },
  { id: "browser-agent", label: "Browser", icon: Globe, phase: "Phase 4" },
  { id: "memory", label: "Memory", icon: Brain, phase: "Phase 4" },
  { id: "plans", label: "Plans", icon: ClipboardList, phase: "Phase 4" },
  { id: "settings", label: "Settings", icon: Settings, phase: "Phase 1" },
]
