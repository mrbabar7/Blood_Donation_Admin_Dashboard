import React from "react";

export default function KpiCard({ label, value, trend, icon }: { label: string; value: string | number; trend?: string; icon?: string }) {
  return (
    <div className="card">
      {icon && <div style={{ fontSize: 20, marginBottom: 10 }}>{icon}</div>}
      <div style={{ fontSize: 26, fontWeight: 800 }}>{value}</div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
        <span style={{ color: "var(--text-secondary)", fontSize: 12 }}>{label}</span>
        {trend && <span style={{ color: "var(--success)", fontSize: 12, fontWeight: 700 }}>{trend}</span>}
      </div>
    </div>
  );
}
