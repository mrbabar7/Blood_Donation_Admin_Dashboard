import React, { useState } from "react";

// Dependency-free SVG charts. All colours come from CSS variables so they follow light/dark.

export function Sparkline({ values, color = "var(--crimson)", height = 36, width = 120 }: { values: number[]; color?: string; height?: number; width?: number }) {
  if (values.length < 2) return <div style={{ height, width }} />;
  const max = Math.max(1, ...values);
  const step = width / (values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(height - 3 - (v / max) * (height - 6)).toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function AreaChart({
  labels, values, color = "var(--crimson)", height = 190, emptyText = "No data yet",
}: { labels: string[]; values: number[]; color?: string; height?: number; emptyText?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  const H = height;
  const padL = 30, padR = 8, padT = 12, padB = 24;
  if (values.length === 0 || values.every((v) => v === 0)) {
    return <div className="muted" style={{ height, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13 }}>{emptyText}</div>;
  }
  const max = Math.max(1, ...values);
  const niceMax = Math.ceil(max / 4) * 4 || 4;
  const x = (i: number) => padL + (values.length === 1 ? (W - padL - padR) / 2 : (i * (W - padL - padR)) / (values.length - 1));
  const y = (v: number) => padT + (1 - v / niceMax) * (H - padT - padB);
  const line = values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${x(values.length - 1).toFixed(1)},${H - padB} L${x(0).toFixed(1)},${H - padB} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(niceMax * t));
  const every = Math.ceil(labels.length / 7);
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.22" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeDasharray="3 4" />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="10.5" fill="var(--text-faint)">{t}</text>
          </g>
        ))}
        <path d={area} fill="url(#areaFill)" />
        <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {labels.map((l, i) => (i % every === 0 ? <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10.5" fill="var(--text-faint)">{l}</text> : null))}
        {values.map((v, i) => (
          <g key={i} onMouseEnter={() => setHover(i)}>
            <rect x={x(i) - 14} y={padT} width={28} height={H - padT - padB} fill="transparent" />
            {hover === i && <circle cx={x(i)} cy={y(v)} r="4.5" fill={color} stroke="var(--surface)" strokeWidth="2" />}
          </g>
        ))}
      </svg>
      {hover !== null && (
        <div style={{ position: "absolute", top: 0, left: `${(x(hover) / W) * 100}%`, transform: "translateX(-50%)", background: "var(--text-primary)", color: "var(--bg)", padding: "3px 8px", borderRadius: 6, fontSize: 12, pointerEvents: "none", whiteSpace: "nowrap" }}>
          {labels[hover]}: <strong>{values[hover]}</strong>
        </div>
      )}
    </div>
  );
}

export function BarChart({
  labels, values, color = "var(--indigo)", height = 170, emptyText = "No data yet",
}: { labels: string[]; values: number[]; color?: string; height?: number; emptyText?: string }) {
  const max = Math.max(1, ...values);
  if (values.length === 0 || values.every((v) => v === 0)) {
    return <div className="muted" style={{ height, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13 }}>{emptyText}</div>;
  }
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height }}>
      {values.map((v, i) => (
        <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, minWidth: 0, height: "100%", justifyContent: "flex-end" }}>
          <span className="num" style={{ fontSize: 11, color: "var(--text-secondary)" }}>{v}</span>
          <div title={`${labels[i]}: ${v}`} style={{ width: "100%", maxWidth: 40, height: `${Math.max(3, (v / max) * (height - 40))}px`, background: color, borderRadius: "6px 6px 2px 2px", opacity: 0.92 }} />
          <span className="truncate" style={{ fontSize: 10.5, color: "var(--text-faint)", maxWidth: "100%" }}>{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

export function Donut({
  parts, size = 140, thickness = 18, center,
}: { parts: { label: string; value: number; color: string }[]; size?: number; thickness?: number; center?: React.ReactNode }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }} role="img">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-hover)" strokeWidth={thickness} />
        {total > 0 && parts.map((p, i) => {
          const len = (p.value / total) * c;
          const el = (
            <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={thickness}
              strokeDasharray={`${Math.max(0, len - 2)} ${c - Math.max(0, len - 2)}`} strokeDashoffset={-offset} />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center" }}>{center}</div>
    </div>
  );
}

export function HBar({ label, value, max, color = "var(--crimson)", suffix }: { label: string; value: number; max: number; color?: string; suffix?: string }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div className="row" style={{ justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
        <span className="truncate">{label}</span>
        <span className="num muted">{value}{suffix}</span>
      </div>
      <div style={{ height: 6, background: "var(--surface-hover)", borderRadius: 3 }}>
        <div style={{ height: 6, width: `${max ? Math.min(100, (value / max) * 100) : 0}%`, background: color, borderRadius: 3 }} />
      </div>
    </div>
  );
}

// The ECG motif used once on the dashboard: a quiet baseline with one sweeping pulse.
export function EcgLine({ height = 54, urgent = false }: { height?: number; urgent?: boolean }) {
  const d = "M0 30 H70 L82 30 L92 8 L104 52 L116 18 L124 30 H210 L222 30 L232 12 L244 48 L256 22 L264 30 H360 L372 30 L382 6 L394 54 L406 18 L414 30 H520 L532 30 L542 10 L554 50 L566 22 L574 30 H600";
  const color = urgent ? "var(--crimson)" : "var(--teal)";
  return (
    <svg className="ecg" viewBox="0 0 600 60" width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeOpacity="0.22" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      <path className="sweep" d={d} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
