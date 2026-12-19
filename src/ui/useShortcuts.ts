import { useEffect, useRef } from "react";

// Keyboard shortcuts for agent screens. Single keys are ignored while the agent is typing in a field
// (or holding Ctrl/Cmd/Alt), so they never fight with the message box. Pass a stable-ish map; the latest
// handlers are always used.
//   keys: "j", "k", "/", "?", "Escape", "alt+r" ...
export function useShortcuts(map: Record<string, (e: KeyboardEvent) => void>, enabled = true) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      const combo = `${e.altKey ? "alt+" : ""}${e.key.length === 1 ? e.key.toLowerCase() : e.key}`;
      const fn = ref.current[combo];
      if (!fn) return;
      if (typing && !e.altKey && combo !== "Escape") return; // plain keys never fire while typing
      if ((e.ctrlKey || e.metaKey) && !e.altKey) return;
      fn(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
