import { Component, type ReactNode } from "react"
import { VStack } from "@astryxdesign/core/VStack"
import { Heading } from "@astryxdesign/core/Heading"
import { Text } from "@astryxdesign/core/Text"
import { Button } from "@astryxdesign/core/Button"

type Props = { children: ReactNode }
type State = { error: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error("renderer-react boundary", error)
  }

  render() {
    if (this.state.error) {
      return (
        <VStack gap={3} padding={6}>
          <Heading level={1}>Something broke in this view</Heading>
          <Text>{this.state.error.message}</Text>
          <Button label="Reload view" onClick={() => this.setState({ error: null })} />
        </VStack>
      )
    }
    return this.props.children
  }
}
