/**
 * Pure helpers for the React Browser Agent panel — ported faithfully
 * from the classic Solid renderer's views/BrowserAgentTab.tsx. The
 * page-inspection script, agent prompt shape, action descriptions and
 * URL normalization are byte-for-byte the classic logic; only the
 * framework binding (signals -> React state) differs, and that lives
 * in BrowserPanel.tsx.
 */
import type { BrowserAction } from "./browser-agent-protocol.ts"

export const MAX_AGENT_STEPS = 15
export const BROWSER_USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
export const BROWSER_MODEL_STORAGE_KEY = "grok-browser-agent-model"

export type BrowserControl = {
  selector: string
  tag: string
  type: string
  label: string
  disabled: boolean
}

export type BrowserPageTool = { name: string; description: string; inputSchema: unknown; kind: "native" | "form" }

export type BrowserPageState = {
  url: string
  title: string
  text: string
  screenshotPath: string
  viewport: { width: number; height: number }
  scroll: { x: number; y: number; maxY: number }
  controls: BrowserControl[]
  tools: BrowserPageTool[]
  webMcpAvailable: boolean
}

export type BrowserChatEntry = { id: string; role: "user" | "assistant" | "action"; text: string }

export const asUrl = (input: string): string => {
  const value = input.trim()
  if (!value) return ""
  return /^https?:\/\//i.test(value) ? value : `https://${value}`
}

export const wait = (ms: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, ms))

export const publicText = (text: string): string => text
  .replace(/<browser_action>[\s\S]*?<\/browser_action>/gi, "")
  .replace(/<browser_done>[\s\S]*?<\/browser_done>/gi, "")
  .replace(/<think(?:ing)?[\s\S]*?<\/think(?:ing)?>/gi, "")
  .trim()

export const describeAction = (action: BrowserAction): string => {
  if (action.type === "navigate") return `Opening ${action.url}`
  if (action.type === "click") return `Clicking ${action.selector}`
  if (action.type === "type") return `Typing into ${action.selector}`
  if (action.type === "hover") return `Hovering over ${action.selector}`
  if (action.type === "select") return `Selecting ${action.value} in ${action.selector}`
  if (action.type === "click_at") return `Clicking at ${action.x}, ${action.y}`
  if (action.type === "scroll") return `Scrolling ${Math.abs(action.pixels)}px ${action.pixels < 0 ? "up" : "down"}`
  if (action.type === "press") return `Pressing ${action.key}${action.selector ? ` in ${action.selector}` : ""}`
  if (action.type === "webmcp") return `Calling WebMCP tool ${action.name}`
  if (action.type === "screenshot") return "Capturing a fresh screenshot"
  if (action.type === "wait") return `Waiting ${Math.min(action.ms, 5_000)}ms`
  return action.type === "back" ? "Going back" : action.type === "forward" ? "Going forward" : "Reloading the page"
}

export const pageInspectionScript = `(async () => {
  const selectorFor = (element) => {
    if (element.id) return '#' + CSS.escape(element.id)
    const parts = []
    let current = element
    while (current && current.nodeType === Node.ELEMENT_NODE && current !== document.body) {
      let part = current.tagName.toLowerCase()
      const name = current.getAttribute('name')
      if (name) part += '[name="' + CSS.escape(name) + '"]'
      else {
        const siblings = Array.from(current.parentElement?.children || []).filter((item) => item.tagName === current.tagName)
        if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(current) + 1) + ')'
      }
      parts.unshift(part)
      current = current.parentElement
    }
    return 'body > ' + parts.join(' > ')
  }
  const controls = Array.from(document.querySelectorAll('a[href],button,input,textarea,select,[role="button"],[contenteditable="true"]'))
    .filter((element) => {
      const style = getComputedStyle(element)
      const rect = element.getBoundingClientRect()
      return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0
    })
    .slice(0, 120)
    .map((element) => ({
      selector: selectorFor(element),
      tag: element.tagName.toLowerCase(),
      type: element.getAttribute('type') || '',
      label: (element.getAttribute('aria-label') || element.getAttribute('placeholder') || element.textContent || element.getAttribute('title') || element.getAttribute('name') || '').trim().replace(/\\s+/g, ' ').slice(0, 100),
      disabled: Boolean(element.disabled || element.getAttribute('aria-disabled') === 'true')
    }))
  const modelContext = document.modelContext
  let nativeTools = []
  if (modelContext && typeof modelContext.getTools === 'function') {
    try {
      const discovered = await modelContext.getTools()
      nativeTools = Array.from(discovered || []).slice(0, 50).map((tool) => ({
        name: String(tool.name || ''),
        description: String(tool.description || ''),
        inputSchema: tool.inputSchema || { type: 'object', properties: {} },
        kind: 'native'
      })).filter((tool) => tool.name)
    } catch {}
  }
  const formTools = Array.from(document.forms).slice(0, 30).map((form, index) => {
    const properties = {}
    const required = []
    for (const field of Array.from(form.elements)) {
      const name = field.name || field.id
      if (!name || !('value' in field) || field.type === 'submit' || field.type === 'button') continue
      const property = { type: field.type === 'number' || field.type === 'range' ? 'number' : field.type === 'checkbox' ? 'boolean' : 'string' }
      if (field.placeholder) property.description = field.placeholder
      if (field.tagName === 'SELECT') property.enum = Array.from(field.options).map((option) => option.value)
      properties[name] = property
      if (field.required) required.push(name)
    }
    return {
      name: 'form-submit-' + index,
      description: (form.getAttribute('aria-label') || form.getAttribute('name') || form.id || 'Submit the visible form').trim(),
      inputSchema: { type: 'object', properties, required },
      kind: 'form'
    }
  })
  return {
    url: location.href,
    title: document.title,
    text: (document.body?.innerText || '').replace(/\\n{3,}/g, '\\n\\n').slice(0, 16000),
    viewport: { width: innerWidth, height: innerHeight },
    scroll: { x: scrollX, y: scrollY, maxY: Math.max(0, document.documentElement.scrollHeight - innerHeight) },
    controls,
    tools: [...nativeTools, ...formTools],
    webMcpAvailable: Boolean(modelContext)
  }
})()`

export const buildAgentPrompt = (task: string, page: BrowserPageState, history: string[], step: number): string => `You are the Grok Browser Agent inside Grok Build Desktop. You control the live embedded browser shown beside your chat.

USER TASK
${task}

CURRENT PAGE
URL: ${page.url}
Title: ${page.title}
Viewport: ${page.viewport.width}x${page.viewport.height}
Scroll: ${page.scroll.y}/${page.scroll.maxY}
Screenshot: ${page.screenshotPath}

PAGE-NATIVE WEBMCP TOOLS
${page.tools.map((tool) => `- ${tool.name} [${tool.kind}] | ${tool.description || "No description"} | schema: ${JSON.stringify(tool.inputSchema)}`).join("\n") || "- none exposed; use Browser Use fallback actions"}

INTERACTIVE ELEMENTS (use these exact CSS selectors)
${page.controls.map((control) => `- ${control.selector} | ${control.tag}${control.type ? `/${control.type}` : ""} | ${control.label || "unlabelled"}${control.disabled ? " | disabled" : ""}`).join("\n") || "- none detected"}

VISIBLE PAGE TEXT
${page.text}

ACTION HISTORY
${history.join("\n") || "No actions yet."}

This is step ${step} of ${MAX_AGENT_STEPS} in a Browser Use-style plan/action/observe loop. First reason from the current DOM, screenshot path, page-native tools, and action history. Prefer a page-native WebMCP tool when it directly matches the task; otherwise use the universal browser actions. Choose exactly ONE next action. Use only an exact selector listed above. After every action the host will capture a new DOM state and screenshot and ask you to reassess. Do not claim success until the NEW page state proves it. Do not perform purchases, account changes, destructive actions, or send/publish anything unless the user's task explicitly asked for that exact action. Never request or expose passwords, tokens, or payment data.

If the current URL is about:blank, infer a safe initial destination from the user's task and make navigate your first action. You do not need the user to open a page first.

Return exactly one JSON object and nothing else:
{"kind":"action","action":{"type":"navigate","url":"https://example.com"}}
{"kind":"action","action":{"type":"click","selector":"#search"}}
{"kind":"action","action":{"type":"type","selector":"input[name=q]","text":"query"}}
{"kind":"action","action":{"type":"webmcp","name":"tool-name","arguments":{"key":"value"}}}

When the task is verifiably finished, return:
{"kind":"done","summary":"what was accomplished and what the page now shows"}`

/** Append a chat entry, skipping blanks — the classic appendChat contract. */
export const appendChatEntry = (entries: BrowserChatEntry[], role: BrowserChatEntry["role"], text: string, id: string): BrowserChatEntry[] => {
  if (!text.trim()) return entries
  return [...entries, { id, role, text: text.trim() }]
}
