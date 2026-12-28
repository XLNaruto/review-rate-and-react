import { Component, type ReactNode } from "react";
import LinkMessage from "../pages/link/LinkMessage";

// Shows a message with "Try again" instead of a blank page when a page crashes
// or its code can't be loaded. Trying again reloads the page.
class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <LinkMessage reason="error" busy={false} onRetry={() => window.location.reload()} />;
  }
}

export default PageErrorBoundary;
