import type { ReactNode } from "react"
import { HStack } from "@astryxdesign/core/HStack"
import { VStack } from "@astryxdesign/core/VStack"
import { Heading } from "@astryxdesign/core/Heading"
import { Text } from "@astryxdesign/core/Text"

/**
 * The one panel header (UX redesign): every view opens with the same
 * anatomy — title, an optional one-sentence description written for
 * the user, and right-aligned actions. No view invents its own header
 * and no view's title hides inside a contextual sidebar.
 */
export function PanelHeader({ title, description, actions }: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <HStack gap={4} align="start">
      <VStack gap={1}>
        <Heading level={1}>{title}</Heading>
        {description ? <Text type="supporting">{description}</Text> : null}
      </VStack>
      {actions ? (
        <div style={{ marginLeft: "auto" }}>
          <HStack gap={2} align="center">{actions}</HStack>
        </div>
      ) : null}
    </HStack>
  )
}

/** Standard page padding for text/data panels (UX token rule: 24px). */
export const PANEL_PADDING = 6
