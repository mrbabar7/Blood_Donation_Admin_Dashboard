import React, { useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import { initials } from "./format";

export function Avatar({ name, src, online, size = 34 }: { name?: string; src?: string; online?: boolean; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.max(11, size * 0.38) }}>
      {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : initials(name)}
      {online && <span className="presence" />}
    </span>
  );
}

export function Skeleton({ w = "100%", h = 14, r }: { w?: number | string; h?: number; r?: number }) {
  return <div className="skeleton" style={{ width: w, height: h, borderRadius: r }} />;
}

export function SkeletonRows({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: `2fr repeat(${cols - 1}, 1fr)`, gap: 16 }}>
          {Array.from({ length: cols }).map((__, j) => <Skeleton key={j} h={14} />)}
        </div>
      ))}
    </div>
  );
}

export function Empty({ icon = "inbox", title, hint, action }: { icon?: string; title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="ico"><Icon name={icon} size={22} /></div>
      <strong>{title}</strong>
      {hint && <span style={{ maxWidth: 360 }}>{hint}</span>}
      {action && <div style={{ marginTop: 10 }}>{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div style={{ minWidth: 0 }}>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div className="spacer" />
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

export function Tabs<T extends string>({
  value, onChange, items,
}: { value: T; onChange: (v: T) => void; items: { key: T; label: string; count?: number; hot?: boolean; icon?: string }[] }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((it) => (
        <button key={it.key} role="tab" aria-selected={value === it.key} className={`tab ${value === it.key ? "active" : ""}`} onClick={() => onChange(it.key)}>
          {it.icon && <Icon name={it.icon} size={15} />}
          {it.label}
          {it.count !== undefined && it.count > 0 && <span className={`count ${it.hot ? "hot" : ""}`}>{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({
  value, onChange, items,
}: { value: T; onChange: (v: T) => void; items: { key: T; label: string; icon?: string }[] }) {
  return (
    <div className="seg">
      {items.map((it) => (
        <button key={it.key} className={value === it.key ? "on" : ""} onClick={() => onChange(it.key)}>
          {it.icon && <Icon name={it.icon} size={14} />}{it.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <span className="switch">
      <input type="checkbox" role="switch" aria-label={label} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <i />
    </span>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder, width = 280, inputRef }: { value: string; onChange: (v: string) => void; placeholder?: string; width?: number | string; inputRef?: React.RefObject<HTMLInputElement> }) {
  return (
    <div className="search" style={{ width }}>
      <Icon name="search" size={16} />
      <input ref={inputRef} className="input" value={value} placeholder={placeholder || "Search"} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function Pager({ page, totalPages, total, onPage }: { page: number; totalPages: number; total?: number; onPage: (p: number) => void }) {
  return (
    <div className="row" style={{ justifyContent: "space-between", padding: "12px 16px", borderTop: "1px solid var(--border)" }}>
      <span className="muted num" style={{ fontSize: 12.5 }}>{total !== undefined ? `${total.toLocaleString()} total · ` : ""}Page {page} of {totalPages}</span>
      <div className="row" style={{ gap: 6 }}>
        <button className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}><Icon name="chevleft" size={14} />Prev</button>
        <button className="btn btn-outline btn-sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next<Icon name="chevright" size={14} /></button>
      </div>
    </div>
  );
}

export function BloodTag({ type }: { type?: string | null }) {
  if (!type) return null;
  return <span className="blood">{type}</span>;
}

export function Stat({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: "hot" | "ok" | "warn" }) {
  const color = tone === "hot" ? "var(--crimson)" : tone === "ok" ? "var(--success)" : tone === "warn" ? "var(--amber)" : undefined;
  return (
    <div className="card kpi">
      <span className="l">{label}</span>
      <span className="v num" style={{ color }}>{value}</span>
      {hint && <span className="faint" style={{ fontSize: 12 }}>{hint}</span>}
    </div>
  );
}

// Debounce a fast-changing value (search boxes).
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

// Simple "run once on mount / when deps change, with loading + error" helper.
export function useLoad<T>(fn: () => Promise<T>, deps: any[]): { data: T | null; loading: boolean; error: string; reload: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fn()
      .then((d) => { if (!cancelled && alive.current) { setData(d); setError(""); } })
      .catch((e: any) => { if (!cancelled && alive.current) setError(e?.response?.data?.message || e?.message || "Couldn't load this."); })
      .finally(() => { if (!cancelled && alive.current) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, loading, error, reload: () => setTick((t) => t + 1) };
}
