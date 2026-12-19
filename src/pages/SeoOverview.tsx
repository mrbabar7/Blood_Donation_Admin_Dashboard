import React, { useEffect, useState } from "react";
import PageLoading from "../ui/PageLoading";

import { adminApi } from "../api/admin";

export default function SeoOverview() {
  const [data, setData] = useState<{ totalPages: number; issues: { text: string; severity: string }[]; note: string } | null>(null);

  useEffect(() => { adminApi.seoOverview().then((res) => setData(res.data)); }, []);

  if (!data) return <PageLoading />;

  return (
    <div>
      <h1 style={{ marginTop: 0, marginBottom: 16 }}>SEO Overview</h1>

      <div className="card" style={{ marginBottom: 16, background: "rgba(245,166,35,0.08)", border: "1px solid var(--amber)" }}>
        <div style={{ fontSize: 13 }}>{data.note}</div>
      </div>

      <div className="card" style={{ marginBottom: 16, textAlign: "center" }}>
        <div style={{ fontSize: 30, fontWeight: 800 }}>{data.totalPages}</div>
        <div style={{ color: "var(--text-secondary)", fontSize: 12 }}>Pages with real, admin-managed meta tags</div>
      </div>

      <div className="card">
        <strong>Open issues</strong>
        <div style={{ marginTop: 14 }}>
          {data.issues.length === 0 ? (
            <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>No issues detected in real meta coverage. 🎉</div>
          ) : (
            data.issues.map((i, idx) => (
              <div key={idx} style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
                <span style={{ fontSize: 13 }}>{i.text}</span>
                <span className={`badge ${i.severity === "high" ? "badge-coral" : i.severity === "medium" ? "badge-amber" : "badge-muted"}`}>{i.severity}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
