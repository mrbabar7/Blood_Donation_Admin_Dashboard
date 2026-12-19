import React from "react";
import Icon from "../ui/Icon";

// A page that throws must never blank the whole console. This catches the error, shows what went
// wrong in plain words, and lets staff retry or go back — the sidebar and top bar keep working.
type State = { error: Error | null };

export default class ErrorBoundary extends React.Component<{ children?: any; resetKey?: string }, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State { return { error }; }
  componentDidCatch(error: Error) { console.error("Page crashed:", error); }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card" style={{ maxWidth: 640, margin: "40px auto", textAlign: "center", padding: 32 }}>
        <div style={{ width: 48, height: 48, borderRadius: 24, background: "var(--crimson-soft)", color: "var(--crimson)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Icon name="alert" size={24} /></div>
        <h2 style={{ margin: "14px 0 6px" }}>This page hit a problem</h2>
        <p className="muted" style={{ margin: "0 0 14px" }}>The rest of the console still works. You can try again, or head back to the dashboard.</p>
        <code style={{ display: "block", padding: 10, textAlign: "left", overflow: "auto", maxHeight: 120 }}>{this.state.error.message}</code>
        <div className="row" style={{ justifyContent: "center", marginTop: 18 }}>
          <button className="btn btn-primary" onClick={() => this.setState({ error: null })}>Try again</button>
          <a className="btn btn-outline" href="/">Dashboard</a>
        </div>
      </div>
    );
  }
}
