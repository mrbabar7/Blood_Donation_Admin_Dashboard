import React, { useEffect, useState } from "react";
import PageLoading from "../ui/PageLoading";
import KpiCard from "../components/KpiCard";
import { adminApi } from "../api/admin";

type AnalyticsData = {
  totalDonationsYTD: number; newDonorsYTD: number; donorCount: number;
  monthlyDonations: { month: string; count: number }[];
  demandByCity: { city: string; pct: number }[];
  bloodGroupBreakdown: { group: string; pct: number }[];
};

export default function Analytics() {
  const [data, setData] = useState<AnalyticsData | null>(null);

  useEffect(() => {
    adminApi.analytics().then((res) => setData(res.data));
  }, []);

  if (!data) return <PageLoading />;

  const maxCount = Math.max(1, ...data.monthlyDonations.map((d) => d.count));

  return (
    <div>
      <h1 style={{ marginTop: 0, marginBottom: 16 }}>Analytics & Reports</h1>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 20 }}>
        <KpiCard icon="🩸" label="Total donations (YTD)" value={data.totalDonationsYTD.toLocaleString()} />
        <KpiCard icon="👥" label="New donor signups (YTD)" value={data.newDonorsYTD.toLocaleString()} />
        <KpiCard icon="📈" label="Total donor base" value={data.donorCount.toLocaleString()} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 16, marginBottom: 20 }}>
        <div className="card">
          <strong>Donations over time</strong>
          <div style={{ color: "var(--text-secondary)", fontSize: 12, marginBottom: 16 }}>Last 12 months</div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 140, overflowX: "auto" }}>
            {data.monthlyDonations.length === 0 ? (
              <span style={{ color: "var(--text-secondary)", fontSize: 13 }}>No completed donations logged yet.</span>
            ) : (
              data.monthlyDonations.map((m) => (
                <div key={m.month} style={{ minWidth: 28, textAlign: "center" }}>
                  <div style={{ height: `${(m.count / maxCount) * 110}px`, background: "var(--indigo)", borderRadius: 4, marginBottom: 6 }} title={`${m.count}`} />
                  <span style={{ fontSize: 9, color: "var(--text-secondary)" }}>{m.month.slice(5)}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card">
          <strong>Demand by city</strong>
          <div style={{ color: "var(--text-secondary)", fontSize: 12, marginBottom: 16 }}>Share of total requests</div>
          {data.demandByCity.length === 0 ? (
            <span style={{ color: "var(--text-secondary)", fontSize: 13 }}>No requests logged yet.</span>
          ) : (
            data.demandByCity.map((c) => (
              <div key={c.city} style={{ marginBottom: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}><span>{c.city}</span><span>{c.pct}%</span></div>
                <div style={{ height: 5, background: "var(--surface-alt)", borderRadius: 3 }}><div style={{ height: 5, width: `${c.pct}%`, background: "var(--teal)", borderRadius: 3 }} /></div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="card">
        <strong>Blood group breakdown</strong>
        <div style={{ color: "var(--text-secondary)", fontSize: 12, marginBottom: 14 }}>Share of all requests, all time</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          {data.bloodGroupBreakdown.map((g) => (
            <span key={g.group} className="badge badge-coral">{g.group} · {g.pct}%</span>
          ))}
        </div>
      </div>
    </div>
  );
}
