/**
 * renderer-react/App.tsx — React shell scaffold (Phase 0 exit / Phase 1 start).
 *
 * Proves the Astryx + React pipeline end to end against the real preload API:
 * live grok-local backend status and the SystemOne decision-layer status.
 * The full AppShell (activity rail, panels, palette) lands in Phase 1.
 */
import { useCallback, useEffect, useState } from "react"
import { VStack } from "@astryxdesign/core/VStack"
import { HStack } from "@astryxdesign/core/HStack"
import { Heading } from "@astryxdesign/core/Heading"
import { Text } from "@astryxdesign/core/Text"
import { Card } from "@astryxdesign/core/Card"
import { Button } from "@astryxdesign/core/Button"
import { RefreshCw } from "lucide-react"

type BackendStatus = Awaited<ReturnType<typeof window.api.backend.status>>
type SystemOneStatus = Awaited<ReturnType<typeof window.api.systemone.status>>

export function App() {
  const [backend, setBackend] = useState<BackendStatus | null>(null)
  const [systemone, setSystemone] = useState<SystemOneStatus | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const [b, s] = await Promise.all([
        window.api.backend.status(),
        window.api.systemone.status(),
      ])
      setBackend(b)
      setSystemone(s)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return (
    <VStack gap={4} padding={6}>
      <HStack gap={3} align="center">
        <Heading level={1}>Grok Build Desktop</Heading>
        <Text>React + Astryx shell — modernization scaffold</Text>
        <Button label="Refresh status" icon={<RefreshCw size={14} />} onClick={() => void refresh()} />
      </HStack>
      {error ? (
        <Card variant="red" padding={4}>
          <Text>Could not reach the main process: {error}</Text>
        </Card>
      ) : null}
      <Card padding={4}>
        <VStack gap={2}>
          <Heading level={2}>grok-local backend</Heading>
          <Text>
            {backend
              ? backend.available
                ? `Available — ${backend.command} ${backend.version ?? ""}`.trim()
                : `Unavailable — ${backend.error ?? backend.command}`
              : "Probing…"}
          </Text>
        </VStack>
      </Card>
      <Card padding={4}>
        <VStack gap={2}>
          <Heading level={2}>SystemOne decision layer</Heading>
          <Text>
            {systemone
              ? `Shim ${systemone.shimHealthy ? "healthy" : "down"} at ${systemone.shimUrl} · decision ${systemone.decisionModel} / fast ${systemone.fastModel} · model_selection ${systemone.modelSelection} · thinking ${systemone.thinking}`
              : "Probing…"}
          </Text>
        </VStack>
      </Card>
    </VStack>
  )
}
