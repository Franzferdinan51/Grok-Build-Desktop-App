import { VStack } from "@astryxdesign/core/VStack"
import { Card } from "@astryxdesign/core/Card"
import { Text } from "@astryxdesign/core/Text"
import { useShell } from "./store"

const VARIANT = { success: "green", error: "red", info: "blue" } as const

export function ToastHub() {
  const toasts = useShell((s) => s.toasts)
  const dismiss = useShell((s) => s.dismissToast)
  if (toasts.length === 0) return null
  return (
    <div className="toast-hub" role="status" aria-live="polite">
      <VStack gap={2}>
        {toasts.map((t) => (
          <Card key={t.id} variant={VARIANT[t.kind]} padding={3}>
            <button className="toast-close" aria-label="Dismiss notification" onClick={() => dismiss(t.id)}>×</button>
            <Text weight="semibold">{t.title}</Text>
            {t.body ? <Text type="supporting">{t.body}</Text> : null}
          </Card>
        ))}
      </VStack>
    </div>
  )
}
