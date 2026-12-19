import { useEffect, useRef } from "react";
import { useRealtime } from "./RealtimeContext";

// Re-runs `reload` when the server reports that one of `entities` changed (new user, request, review…).
//  - Changes are debounced so a burst becomes one refresh.
//  - It never refreshes more often than every `minGapMs` (default 5 s), however busy the platform is — under heavy
//    traffic a page refreshes at a steady pace instead of once per event.
//  - While the tab is hidden nothing is fetched; if something changed meanwhile, ONE refresh runs when the admin
//    comes back to the tab.
//  - After the live connection returns (it dropped), one refresh catches anything missed while offline.
// entities: "users" | "donors" | "requests" | "verification" | "reviews" | "heroes" | "support" | "safety" | "privacy" | "content" | "regions" | "calls"
// ops (optional): limit to "created" | "updated" | "deleted".
export function useLiveRefresh(entities: string | string[], reload: () => void, opts: { ops?: string[]; debounceMs?: number; minGapMs?: number } = {}) {
  const { subscribe, connected } = useRealtime();
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  const list = Array.isArray(entities) ? entities.join(",") : entities;
  const ops = (opts.ops || []).join(",");
  const wait = opts.debounceMs ?? 600;
  const gap = opts.minGapMs ?? 5000;
  const lastRun = useRef(0);
  const dirty = useRef(false);

  useEffect(() => {
    const wanted = new Set(list.split(","));
    const wantedOps = ops ? new Set(ops.split(",")) : null;
    let timer: number | undefined;
    const fire = () => {
      timer = undefined;
      if (document.visibilityState !== "visible") { dirty.current = true; return; }
      lastRun.current = Date.now(); dirty.current = false;
      reloadRef.current();
    };
    const schedule = () => {
      window.clearTimeout(timer);
      const sinceLast = Date.now() - lastRun.current;
      timer = window.setTimeout(fire, Math.max(wait, gap - sinceLast));
    };
    const off = subscribe("admin:data", (p: { entity?: string; op?: string }) => {
      if (!p?.entity || !wanted.has(p.entity)) return;
      if (wantedOps && (!p.op || !wantedOps.has(p.op))) return;
      schedule();
    });
    const onVisible = () => { if (document.visibilityState === "visible" && dirty.current) schedule(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { off(); window.clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [subscribe, list, ops, wait, gap]);

  // Reconnected -> one refresh (skip the very first "connected").
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (connected) reloadRef.current();
  }, [connected]);
}
