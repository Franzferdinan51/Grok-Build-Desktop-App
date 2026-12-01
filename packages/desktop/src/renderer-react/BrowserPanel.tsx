/**
 * Browser section — Phase 9 parity port of the classic Solid
 * renderer's views/BrowserAgentTab.tsx to the React shell, on the
 * SAME IPC surface (no new main-process capabilities):
 *
 *  - Embedded <webview> (partition "persist:grok-browser-agent";
 *    webviewTag is already enabled in main/window-factory.ts) with
 *    the classic chrome: tab strip, back/forward/reload, address
 *    bar, loading indicator, footer status.
 *  - Page inspection via webview executeJavaScript with the classic
 *    pageInspectionScript (controls + CSS selectors, WebMCP native
 *    tools, form-derived tools, text <=16k, viewport/scroll) and
 *    screenshots via capturePage -> browserAgent.saveScreenshot.
 *  - The renderer-side agent loop (max 15 steps): prompt built from
 *    page state, planning calls through backend.run with the classic
 *    ephemeral payload (maxTurns 1, plan permission mode, memory
 *    disabled, BROWSER_AGENT_SYSTEM_PROMPT + directive JSON schema),
 *    replies parsed by the ported parseBrowserDirective, actions
 *    executed in-webview. Stop -> backend.cancel().
 *  - The main-process Playwright surface (browserAgent.* preload:
 *    status/nav/snapshot/click/type/screenshot/stop) wired as its
 *    own card — the classic tab only used saveScreenshot from it.
 */
import { createElement, useCallback, useEffect, useRef, useState } from "react"
import { VStack } from "@astryxdesign/core/VStack"
import { HStack } from "@astryxdesign/core/HStack"
import { Heading } from "@astryxdesign/core/Heading"
import { Text } from "@astryxdesign/core/Text"
import { Card } from "@astryxdesign/core/Card"
import { Button } from "@astryxdesign/core/Button"
import { RefreshCw } from "lucide-react"
import { StatusDot } from "@astryxdesign/core/StatusDot"
import { Banner } from "@astryxdesign/core/Banner"
import { PanelHeader, PANEL_PADDING } from "./PanelHeader"
import { notify, useShell } from "./store"
import { activeWorkspaceProject } from "./project-select"
import { BROWSER_AGENT_DIRECTIVE_SCHEMA, BROWSER_AGENT_SYSTEM_PROMPT, parseBrowserDirective, type BrowserAction } from "./browser-agent-protocol"
import { appendChatEntry, asUrl, BROWSER_MODEL_STORAGE_KEY, BROWSER_USER_AGENT, buildAgentPrompt, describeAction, MAX_AGENT_STEPS, pageInspectionScript, publicText, wait, type BrowserChatEntry, type BrowserPageState } from "./browser-agent"

type AgentStatus = Awaited<ReturnType<typeof window.api.browserAgent.status>>
type HostStatus = Awaited<ReturnType<typeof window.api.hostControls.browserStatus>>
type Snapshot = Awaited<ReturnType<typeof window.api.browserAgent.snapshot>>
type RunLog = { kind: "text" | "error"; content: string }

type WebviewEl = HTMLElement & {
  loadURL: (url: string) => Promise<void>
  getURL: () => string
  getTitle: () => string
  canGoBack: () => boolean
  canGoForward: () => boolean
  goBack: () => void
  goForward: () => void
  reload: () => void
  executeJavaScript: (code: string, userGesture?: boolean) => Promise<unknown>
  capturePage: () => Promise<{ toDataURL: () => string }>
  sendInputEvent: (event: { type: string; x: number; y: number; button: string; clickCount: number }) => Promise<void>
}

function kv(label: string, value: string) {
  return (
    <HStack key={label} gap={2}>
      <Text weight="semibold">{label}</Text>
      <Text>{value}</Text>
    </HStack>
  )
}

const WELCOME: BrowserChatEntry = {
  id: "welcome",
  role: "assistant",
  text: "I'm Grok Browser Agent. Tell me where to go or what to do—I can start from this blank tab and control the live browser beside the chat.",
}

export function BrowserPanel() {
  const [agent, setAgent] = useState<AgentStatus | null>(null)
  const [host, setHost] = useState<HostStatus | null>(null)

  const [url, setUrl] = useState("")
  const [pageTitle, setPageTitle] = useState("New tab")
  const [pageUrl, setPageUrl] = useState("about:blank")
  const [pageLoading, setPageLoading] = useState(false)
  const [canBack, setCanBack] = useState(false)
  const [canForward, setCanForward] = useState(false)

  const [chat, setChat] = useState<BrowserChatEntry[]>([WELCOME])
  const [task, setTask] = useState("")
  const [working, setWorking] = useState(false)
  const [agentStep, setAgentStep] = useState(0)
  const [liveText, setLiveText] = useState("")
  const [lastPage, setLastPage] = useState<BrowserPageState | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [agentModel, setAgentModel] = useState<string>(() => {
    try { return window.localStorage.getItem(BROWSER_MODEL_STORAGE_KEY) || "" } catch { return "" }
  })

  const [pwUrl, setPwUrl] = useState("")
  const [pwSelector, setPwSelector] = useState("")
  const [pwText, setPwText] = useState("")
  const [pwNote, setPwNote] = useState("")
  const [pwSnapshot, setPwSnapshot] = useState<Snapshot | null>(null)
  const [pwBusy, setPwBusy] = useState(false)

  const webviewRef = useRef<WebviewEl | null>(null)
  const boundRef = useRef<WebviewEl | null>(null)
  const chatScrollRef = useRef<HTMLDivElement | null>(null)
  const workspaceRef = useRef("")
  const defaultModelRef = useRef("")
  const modelsRef = useRef<string[]>([])
  const stopRequestedRef = useRef(false)
  const workingRef = useRef(false)

  const refreshStatus = useCallback(async () => {
    try { setAgent(await window.api.browserAgent.status()) } catch { setAgent(null) }
    try { setHost(await window.api.hostControls.browserStatus()) } catch { setHost(null) }
  }, [])

  useEffect(() => { void refreshStatus() }, [refreshStatus])

  useEffect(() => {
    let live = true
    window.api.backend.models().then((catalog) => {
      if (!live) return
      setModels(catalog.models)
      modelsRef.current = catalog.models
      defaultModelRef.current = catalog.defaultModel ?? ""
      setAgentModel((current) => current || catalog.defaultModel || "")
    }).catch(() => {})
    return () => { live = false }
  }, [])

  const setSection = useShell((s) => s.setSection)
  const shellProjects = useShell((s) => s.projects)
  const shellActiveId = useShell((s) => s.activeProjectId)
  useEffect(() => {
    const active = activeWorkspaceProject(shellProjects, shellActiveId)
    if (active) workspaceRef.current = active.path
  }, [shellProjects, shellActiveId])

  useEffect(() => {
    const el = chatScrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [chat, working, liveText])

  const appendChat = useCallback((role: BrowserChatEntry["role"], text: string) => {
    setChat((entries) => appendChatEntry(entries, role, text, crypto.randomUUID()))
  }, [])

  const refreshChrome = useCallback(() => {
    const view = webviewRef.current
    if (!view) return
    if (typeof view.getURL === "function") {
      const next = view.getURL() || "about:blank"
      setPageUrl(next)
      if (next !== "about:blank") setUrl(next)
    }
    if (typeof view.getTitle === "function") setPageTitle(view.getTitle() || "Untitled page")
    setCanBack(typeof view.canGoBack === "function" && view.canGoBack())
    setCanForward(typeof view.canGoForward === "function" && view.canGoForward())
  }, [])

  const bindWebview = useCallback((el: WebviewEl | null) => {
    webviewRef.current = el
    if (!el || boundRef.current === el) return
    boundRef.current = el
    el.addEventListener("did-start-loading", () => setPageLoading(true))
    el.addEventListener("did-stop-loading", () => { setPageLoading(false); refreshChrome() })
    el.addEventListener("did-navigate", (event) => {
      const next = (event as Event & { url?: string }).url
      if (next) { setPageUrl(next); setUrl(next) }
      refreshChrome()
    })
    el.addEventListener("page-title-updated", (event) => {
      const title = (event as Event & { title?: string }).title
      if (title) setPageTitle(title)
    })
  }, [refreshChrome])

  const navigate = async (requested = url) => {
    const target = asUrl(requested)
    const view = webviewRef.current
    if (!view || !/^https?:\/\//i.test(target)) return
    setUrl(target)
    await view.loadURL(target)
  }

  const inspectPage = async (): Promise<BrowserPageState> => {
    const view = webviewRef.current
    if (!view) throw new Error("The embedded browser is not ready.")
    const inspected = (await view.executeJavaScript(pageInspectionScript, true)) as Omit<BrowserPageState, "screenshotPath">
    let screenshotPath = ""
    if (typeof view.capturePage === "function") {
      const image = await view.capturePage()
      screenshotPath = await window.api.browserAgent.saveScreenshot(image.toDataURL())
    }
    const state: BrowserPageState = { ...inspected, screenshotPath }
    setPageUrl(state.url)
    setPageTitle(state.title || state.url)
    setUrl(state.url === "about:blank" ? "" : state.url)
    setLastPage(state)
    return state
  }

  const executeAction = async (action: BrowserAction): Promise<{ ok: boolean; detail: string }> => {
    const view = webviewRef.current
    if (!view) return { ok: false, detail: "Embedded browser unavailable" }
    try {
      if (action.type === "navigate") {
        if (!/^https?:\/\//i.test(action.url)) return { ok: false, detail: "Only http(s) URLs are allowed" }
        await view.loadURL(action.url)
        await wait(650)
      } else if (action.type === "click") {
        const selector = JSON.stringify(action.selector)
        const result = (await view.executeJavaScript(`(() => { const element = document.querySelector(${selector}); if (!element) return { ok: false, error: 'Element not found' }; element.scrollIntoView({ block: 'center' }); element.click(); return { ok: true }; })()`, true)) as { ok: boolean; error?: string }
        if (!result.ok) return { ok: false, detail: result.error || "Click failed" }
        await wait(800)
      } else if (action.type === "type") {
        const selector = JSON.stringify(action.selector)
        const value = JSON.stringify(action.text)
        const result = (await view.executeJavaScript(`(() => { const element = document.querySelector(${selector}); if (!element) return { ok: false, error: 'Input not found' }; element.focus(); if ('value' in element) element.value = ${value}; else element.textContent = ${value}; element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true })); return { ok: true }; })()`, true)) as { ok: boolean; error?: string }
        if (!result.ok) return { ok: false, detail: result.error || "Typing failed" }
        await wait(250)
      } else if (action.type === "hover") {
        const selector = JSON.stringify(action.selector)
        const result = (await view.executeJavaScript(`(() => { const element = document.querySelector(${selector}); if (!element) return { ok: false, error: 'Element not found' }; element.scrollIntoView({ block: 'center' }); element.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); element.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true })); return { ok: true }; })()`, true)) as { ok: boolean; error?: string }
        if (!result.ok) return { ok: false, detail: result.error || "Hover failed" }
        await wait(350)
      } else if (action.type === "select") {
        const selector = JSON.stringify(action.selector)
        const value = JSON.stringify(action.value)
        const result = (await view.executeJavaScript(`(() => { const element = document.querySelector(${selector}); if (!(element instanceof HTMLSelectElement)) return { ok: false, error: 'Select not found' }; element.value = ${value}; element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true })); return { ok: true, value: element.value }; })()`, true)) as { ok: boolean; error?: string }
        if (!result.ok) return { ok: false, detail: result.error || "Select failed" }
        await wait(350)
      } else if (action.type === "click_at") {
        const x = Math.max(0, Math.min(10_000, action.x))
        const y = Math.max(0, Math.min(10_000, action.y))
        await view.sendInputEvent({ type: "mouseDown", x, y, button: "left", clickCount: 1 })
        await view.sendInputEvent({ type: "mouseUp", x, y, button: "left", clickCount: 1 })
        await wait(600)
      } else if (action.type === "scroll") {
        const pixels = Math.max(-4000, Math.min(4000, action.pixels))
        await view.executeJavaScript(`window.scrollBy({ top: ${pixels}, behavior: 'smooth' })`, true)
        await wait(600)
      } else if (action.type === "press") {
        const selector = JSON.stringify(action.selector || "body")
        const key = JSON.stringify(action.key)
        const result = (await view.executeJavaScript(`(() => { const element = document.querySelector(${selector}); if (!element) return { ok: false, error: 'Target not found' }; element.focus(); for (const type of ['keydown','keypress','keyup']) element.dispatchEvent(new KeyboardEvent(type, { key: ${key}, code: ${key}, bubbles: true })); if (${key} === 'Enter' && element.form?.requestSubmit) element.form.requestSubmit(); return { ok: true }; })()`, true)) as { ok: boolean; error?: string }
        if (!result.ok) return { ok: false, detail: result.error || "Key press failed" }
        await wait(700)
      } else if (action.type === "webmcp") {
        const name = JSON.stringify(action.name)
        const args = JSON.stringify(action.arguments)
        const result = (await view.executeJavaScript(`(async () => {
          const toolName = ${name}
          const toolArguments = ${args}
          const context = document.modelContext
          if (context && typeof context.executeTool === 'function') {
            try { return { ok: true, result: await context.executeTool(toolName, toolArguments) } }
            catch (error) { return { ok: false, error: String(error) } }
          }
          const match = toolName.match(/^form-submit-(\\d+)$/)
          const form = match ? document.forms[Number(match[1])] : undefined
          if (!form) return { ok: false, error: 'WebMCP tool is no longer available' }
          for (const [key, value] of Object.entries(toolArguments)) {
            const field = form.elements.namedItem(key)
            if (!field) continue
            if (field instanceof RadioNodeList) field.value = String(value)
            else if (field.type === 'checkbox') field.checked = Boolean(value)
            else field.value = String(value)
            field.dispatchEvent(new Event('input', { bubbles: true }))
            field.dispatchEvent(new Event('change', { bubbles: true }))
          }
          form.requestSubmit()
          return { ok: true, result: 'Form submitted' }
        })()`, true)) as { ok: boolean; error?: string; result?: unknown }
        if (!result.ok) return { ok: false, detail: result.error || "WebMCP call failed" }
        await wait(800)
        return { ok: true, detail: `${describeAction(action)} -> ${JSON.stringify(result.result).slice(0, 1000)}` }
      } else if (action.type === "screenshot") {
        await inspectPage()
      } else if (action.type === "back") {
        if (typeof view.canGoBack !== "function" || !view.canGoBack()) return { ok: false, detail: "No previous page" }
        view.goBack(); await wait(700)
      } else if (action.type === "forward") {
        if (typeof view.canGoForward !== "function" || !view.canGoForward()) return { ok: false, detail: "No next page" }
        view.goForward(); await wait(700)
      } else if (action.type === "reload") {
        view.reload(); await wait(700)
      } else if (action.type === "wait") {
        await wait(Math.max(100, Math.min(5_000, action.ms)))
      }
      return { ok: true, detail: describeAction(action) }
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : String(error) }
    }
  }

  /**
   * One ephemeral planning run, mirroring the classic App.run()
   * ephemeral payload and its event collection: subscribe first,
   * accumulate text/error logs for this runId, resolve on its end
   * event. Thoughts are provider-internal and never collected —
   * only the schema-constrained public payload is protocol.
   */
  const runEphemeral = useCallback(async (instruction: string, model: string | undefined): Promise<RunLog[]> => {
    let cwd = workspaceRef.current
    if (!cwd) {
      const scratch = await window.api.projects.scratch()
      cwd = scratch.path
      workspaceRef.current = cwd
    }
    const fallback = [defaultModelRef.current, "nemotron-3-ultra-550b", "grok-4.5", ...modelsRef.current]
      .find((candidate) => candidate && candidate !== model)
    return await new Promise<RunLog[]>((resolve) => {
      const tagged: { runId?: string; log: RunLog }[] = []
      let runId: string | undefined
      let settled = false
      const finish = () => {
        if (settled) return
        settled = true
        off()
        resolve(tagged.filter((t) => !runId || !t.runId || t.runId === runId).map((t) => t.log))
      }
      const off = window.api.backend.onEvent((event) => {
        const eid = typeof event.runId === "string" && event.runId ? event.runId : undefined
        if (event.type === "text" && typeof event.data === "string") {
          tagged.push({ runId: eid, log: { kind: "text", content: event.data } })
          if (!eid || !runId || eid === runId) setLiveText((prev) => prev + event.data)
        } else if (event.type === "error") {
          tagged.push({ runId: eid, log: { kind: "error", content: event.message ?? "run error" } })
        } else if (event.type === "end") {
          if (!eid || !runId || eid === runId) finish()
        }
      })
      window.api.backend.run({
        prompt: instruction,
        cwd,
        model: model || undefined,
        fallbackModel: fallback || undefined,
        autoApprove: false,
        maxTurns: 1,
        disableWebSearch: true,
        subagents: false,
        permissionMode: "plan",
        memory: "disabled",
        systemPrompt: BROWSER_AGENT_SYSTEM_PROMPT,
        verbatim: true,
        jsonSchema: BROWSER_AGENT_DIRECTIVE_SCHEMA,
        noPlan: false,
        longTermMemory: false,
        hostControls: false,
      }).then((result) => {
        if (result.runId) runId = result.runId
        if (!result.ok) {
          tagged.push({ log: { kind: "error", content: "Backend run failed to start." } })
          finish()
        }
      }).catch((error) => {
        tagged.push({ log: { kind: "error", content: error instanceof Error ? error.message : String(error) } })
        finish()
      })
    })
  }, [])

  const runAgent = async (requested?: string) => {
    const userTask = (requested ?? task).trim()
    if (!userTask || workingRef.current) return
    const view = webviewRef.current
    if (!view || typeof view.getURL !== "function") {
      appendChat("assistant", "The embedded browser is still starting. Try again in a moment.")
      return
    }
    setTask("")
    workingRef.current = true
    setWorking(true)
    stopRequestedRef.current = false
    setAgentStep(0)
    setLiveText("")
    appendChat("user", userTask)
    const history: string[] = []
    let planningModel = agentModel || undefined
    try {
      for (let step = 1; step <= MAX_AGENT_STEPS && !stopRequestedRef.current; step += 1) {
        setAgentStep(step)
        setLiveText("")
        const page = await inspectPage()
        const instruction = buildAgentPrompt(userTask, page, history, step)
        let logs = await runEphemeral(instruction, planningModel)
        if (stopRequestedRef.current) break
        let raw = logs.filter((entry) => entry.kind === "text").map((entry) => entry.content).join("\n").trim()
        let directive = parseBrowserDirective(raw)
        let failure = logs.find((entry) => entry.kind === "error")
        if (!directive) {
          const fallbackModel = ["nemotron-3-ultra-550b", "grok-4.5", ...models]
            .find((candidate) => candidate && candidate !== planningModel)
          if (fallbackModel) {
            appendChat("action", `${planningModel || "The selected model"} did not return a browser action. Retrying this step with ${fallbackModel}.`)
            planningModel = fallbackModel
            logs = await runEphemeral(instruction, planningModel)
            if (stopRequestedRef.current) break
            raw = logs.filter((entry) => entry.kind === "text").map((entry) => entry.content).join("\n").trim()
            directive = parseBrowserDirective(raw)
            failure = logs.find((entry) => entry.kind === "error")
          }
        }
        if (failure && !directive) throw new Error(failure.content)
        const status = publicText(raw)
        if (!directive) {
          appendChat("assistant", status || "I couldn't determine a safe next browser action.")
          break
        }
        if (directive.kind === "done") {
          appendChat("assistant", directive.summary || status || "Task complete.")
          break
        }
        const description = describeAction(directive.action)
        appendChat("action", description)
        const result = await executeAction(directive.action)
        history.push(`${step}. ${description} -> ${result.ok ? "ok" : `failed: ${result.detail}`}`)
        if (!result.ok) appendChat("action", `That action failed: ${result.detail}. I'll reassess the live page.`)
        if (step === MAX_AGENT_STEPS) appendChat("assistant", "I reached the 15-step safety limit. The browser is still open at its current state; send another instruction to continue.")
      }
      if (stopRequestedRef.current) appendChat("assistant", "Stopped. I left the browser exactly where it is.")
    } catch (error) {
      appendChat("assistant", `Browser task failed: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setAgentStep(0)
      workingRef.current = false
      setWorking(false)
    }
  }

  const stopAgent = async () => {
    stopRequestedRef.current = true
    await window.api.backend.cancel()
  }

  const pwRun = async (fn: () => Promise<string>) => {
    if (pwBusy) return
    setPwBusy(true)
    try { setPwNote(await fn()) } catch (error) { setPwNote(error instanceof Error ? error.message : String(error)) }
    finally { setPwBusy(false); void refreshStatus() }
  }

  const availableModels = [...new Set([agentModel, ...models].filter(Boolean))]

  return (
    <VStack gap={4} padding={PANEL_PADDING}>
      <PanelHeader
        title="Browser"
        description="An agent that browses the web beside you."
        actions={<Button label="Refresh" icon={<RefreshCw size={14} />} onClick={() => void refreshStatus()} />}
      />

      <Card padding={4} variant={agent?.running ? "green" : undefined}>
        <VStack gap={2}>
          <Heading level={2}>Browser Agent session</Heading>
          {agent === null ? <Text>Loading…</Text> : (
            <>
              <HStack gap={2} align="center">
                <StatusDot variant={agent.running ? "success" : "neutral"} label="Browser Agent status" />
                <Text>{agent.running ? "Running" : "Stopped"}</Text>
              </HStack>
              {agent.url ? kv("URL", agent.url) : null}
              {agent.title ? kv("Page title", agent.title) : null}
            </>
          )}
          {host ? (host.ok ? (
            <Text type="supporting">Host browser control is available ({host.backend}) — the agent can also drive your real browser.</Text>
          ) : (
            <Banner
              status="warning"
              title="Host browser control isn't available"
              description={`${host.error ?? "The host browser backend didn't respond."} The embedded browser above still works.`}
              isDismissable
              endContent={<Button label="Open Settings" onClick={() => setSection("settings")} />}
            />
          )) : null}
        </VStack>
      </Card>

      <div className="browser-react">
        <aside className="browser-chat">
          <header className="browser-chat-header">
            <div>
              <Text weight="semibold">Grok Browser Agent</Text>
              <Text type="supporting">Browser agent · {lastPage?.tools.length ?? 0} tools on this page</Text>
            </div>
            <select
              className="browser-model"
              aria-label="Browser Agent model"
              title="Model used for Browser Agent steps"
              value={agentModel}
              disabled={working}
              onChange={(event) => {
                setAgentModel(event.target.value)
                try { window.localStorage.setItem(BROWSER_MODEL_STORAGE_KEY, event.target.value) } catch { /* storage unavailable */ }
              }}
            >
              {!agentModel ? <option value="">Grok Build default</option> : null}
              {availableModels.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
            </select>
          </header>
          <div className="browser-chat-messages" ref={chatScrollRef}>
            {chat.map((entry) => (
              <article key={entry.id} className={`browser-msg browser-msg-${entry.role}`}>
                {entry.role !== "action" ? <small>{entry.role === "user" ? "You" : "Grok"}</small> : null}
                <p>{entry.text}</p>
              </article>
            ))}
            {working ? (
              <article className="browser-msg browser-msg-assistant">
                <small>Grok · agent step {agentStep || 1}/{MAX_AGENT_STEPS}</small>
                <p>{publicText(liveText) || "Observing the DOM, screenshot, and page tools before the next action…"}</p>
              </article>
            ) : null}
          </div>
          {chat.length === 1 ? (
            <div className="browser-suggestions">
              <Button label="Summarize this page" variant="secondary" onClick={() => setTask("Summarize this page")} />
              <Button label="Find key information" variant="secondary" onClick={() => setTask("Find the most important information on this page")} />
              <Button label="Scroll and inspect" variant="secondary" onClick={() => setTask("Scroll down and tell me what is below")} />
            </div>
          ) : null}
          <div className="browser-composer">
            <textarea
              value={task}
              onInput={(event) => setTask(event.currentTarget.value)}
              onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void runAgent() } }}
              placeholder="Tell Grok what to do in the browser…"
              disabled={working}
            />
            {working
              ? <Button label="Stop" variant="secondary" onClick={() => void stopAgent()} />
              : <Button label="Send" variant="primary" isDisabled={!task.trim()} onClick={() => void runAgent()} />}
          </div>
        </aside>

        <main className="browser-main">
          <header className="browser-tabs">
            <div className="browser-tab"><span>🌐</span><strong>{pageTitle}</strong><span aria-hidden="true">×</span></div>
            <span className="browser-new-tab" aria-hidden="true">+</span>
          </header>
          <div className="browser-toolbar">
            <Button label="←" variant="secondary" aria-label="Back" isDisabled={!canBack} onClick={() => webviewRef.current?.goBack()} />
            <Button label="→" variant="secondary" aria-label="Forward" isDisabled={!canForward} onClick={() => webviewRef.current?.goForward()} />
            <Button label="↻" variant="secondary" aria-label="Reload" onClick={() => webviewRef.current?.reload()} />
            <input
              className="browser-address"
              value={url}
              onInput={(event) => setUrl(event.currentTarget.value)}
              onKeyDown={(event) => { if (event.key === "Enter") void navigate(event.currentTarget.value) }}
              placeholder="Search or enter a URL"
              aria-label="Address"
            />
            <Button label="Go" variant="primary" isDisabled={!url.trim()} onClick={() => void navigate()} />
          </div>
          <div className="browser-viewport">
            {createElement("webview", {
              ref: bindWebview,
              src: "about:blank",
              partition: "persist:grok-browser-agent",
              allowpopups: "",
              useragent: BROWSER_USER_AGENT,
              className: "browser-webview",
            })}
            {pageUrl === "about:blank" ? (
              <div className="browser-welcome">
                <Heading level={2}>Grok Browser</Heading>
                <Text>Enter a URL above. The live page opens here, and Grok controls this exact window from the chat on the left.</Text>
              </div>
            ) : null}
          </div>
          <footer className="browser-footer">
            <span>{pageLoading ? "Loading…" : pageUrl === "about:blank" ? "Ready—ask Grok to open a site" : pageUrl}</span>
            <span>Browser Use agent · DOM + screenshot observation · WebMCP tools + universal fallback</span>
          </footer>
        </main>
      </div>

      <Card padding={4}>
        <VStack gap={3}>
          <Heading level={2}>Playwright controls (main process)</Heading>
          <Text type="supporting">
            The same browserAgent IPC the classic UI exposes from the main process (browser-manager):
            navigate, snapshot, click (CSS selector or index:N), type, screenshot, stop. This drives the
            main-process Playwright page, separate from the embedded webview above.
          </Text>
          <HStack gap={2} align="center">
            <input className="browser-input" value={pwUrl} onInput={(event) => setPwUrl(event.currentTarget.value)} placeholder="https://example.com" aria-label="Playwright URL" />
            <Button label="Navigate" variant="primary" isDisabled={pwBusy || !pwUrl.trim()} onClick={() => void pwRun(async () => {
              const target = asUrl(pwUrl)
              const result = await window.api.browserAgent.nav(target)
              return result.ok ? `Navigated to ${result.url} — ${result.title}` : `Navigation failed for ${result.url}`
            })} />
            <Button label="Snapshot" variant="secondary" isDisabled={pwBusy} onClick={() => void pwRun(async () => {
              const snap = await window.api.browserAgent.snapshot()
              setPwSnapshot(snap)
              return `Snapshot of ${snap.url} — ${snap.controls.length} controls, screenshot ${snap.screenshotPath}`
            })} />
            <Button label="Screenshot" variant="secondary" isDisabled={pwBusy} onClick={() => void pwRun(async () => {
              const shot = await window.api.browserAgent.screenshot()
              return shot.ok ? `Screenshot saved to ${shot.path}` : `Screenshot failed: ${shot.error ?? "unknown error"}`
            })} />
            <Button label="Stop" variant="secondary" isDisabled={pwBusy} onClick={() => void pwRun(async () => {
              await window.api.browserAgent.stop()
              return "Playwright browser stopped."
            })} />
          </HStack>
          <HStack gap={2} align="center">
            <input className="browser-input" value={pwSelector} onInput={(event) => setPwSelector(event.currentTarget.value)} placeholder="CSS selector or index:N" aria-label="Playwright selector" />
            <input className="browser-input" value={pwText} onInput={(event) => setPwText(event.currentTarget.value)} placeholder="Text to type" aria-label="Playwright text" />
            <Button label="Click" variant="secondary" isDisabled={pwBusy || !pwSelector.trim()} onClick={() => void pwRun(async () => {
              const result = await window.api.browserAgent.click(pwSelector)
              return result.ok ? `Clicked ${pwSelector}` : `Click failed: ${result.error ?? "unknown error"}`
            })} />
            <Button label="Type" variant="secondary" isDisabled={pwBusy || !pwSelector.trim()} onClick={() => void pwRun(async () => {
              const result = await window.api.browserAgent.type(pwSelector, pwText)
              return result.ok ? `Typed into ${pwSelector}` : `Type failed: ${result.error ?? "unknown error"}`
            })} />
          </HStack>
          {pwNote ? <Text>{pwNote}</Text> : null}
          {pwSnapshot ? (
            <VStack gap={2}>
              {kv("Snapshot URL", pwSnapshot.url)}
              {kv("Snapshot title", pwSnapshot.title)}
              {kv("Viewport", `${pwSnapshot.viewport.width}x${pwSnapshot.viewport.height}`)}
              {pwSnapshot.controls.slice(0, 30).map((control) => (
                <Text key={control.index} type="supporting">{control.index}. {control.tag}{control.type ? `/${control.type}` : ""} — {control.label || "unlabelled"}{control.disabled ? " (disabled)" : ""}</Text>
              ))}
              <Text type="supporting">{pwSnapshot.text.slice(0, 2000)}</Text>
            </VStack>
          ) : null}
        </VStack>
      </Card>
    </VStack>
  )
}
