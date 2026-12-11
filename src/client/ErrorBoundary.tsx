import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = { children: ReactNode; label?: string }
type State = { error: Error | null }

/**
 * Keeps one broken screen or one failed chunk download from taking down the
 * whole app. Without this, React removes the tree and the page stays black
 * until the user reloads.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep the details for a bug report without printing a stack on the phone.
    ;(globalThis as { __ihLastError?: string }).__ihLastError = `${
      this.props.label ?? 'app'
    }: ${error.message} ${info.componentStack?.slice(0, 300) ?? ''}`
  }

  private retry = () => {
    this.setState({ error: null })
  }

  private reload = () => {
    window.location.reload()
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <main className="wrap section crash-panel" role="alert">
        <span className="eyebrow">Something went wrong</span>
        <h1>This screen did not load</h1>
        <p className="lede">
          Your record is safe. Tap Try again. If the screen stays empty, tap Reload.
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={this.retry}>
            Try again
          </button>
          <button type="button" className="btn ghost" onClick={this.reload}>
            Reload
          </button>
        </div>
        <p className="muted small mono crash-detail">{error.message}</p>
      </main>
    )
  }
}
