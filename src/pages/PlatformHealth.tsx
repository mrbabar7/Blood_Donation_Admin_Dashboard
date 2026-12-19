import React, { useEffect, useState } from "react";
import PageLoading from "../ui/PageLoading";
import { adminApi } from "../api/admin";

type Incident = { _id: string; title: string; status: string; createdBy: { name: string }; createdAt: string; resolvedAt: string | null };

export default function PlatformHealth() {
  const [data, setData] = useState<{ selfCheck: { databaseConnected: boolean; serverUptimeSeconds: number }; openIncidents: number; incidents: Incident[]; note: string } | null>(null);
  const [title, setTitle] = useState("");

  const load = () => adminApi.platformHealth().then((res) => setData(res.data));
  useEffect(() => { load(); }, []);

  const openIncident = async () => {
    if (!title) return;
    await adminApi.createIncident(title);
    setTitle("");
    load();
  };
  const resolve = async (i: Incident) => { await adminApi.resolveIncident(i._id); load(); };

  if (!data) return <PageLoading />;

  const uptimeStr = (() => {
    const h = Math.floor(data.selfCheck.serverUptimeSeconds / 3600);
    const m = Math.floor((data.selfCheck.serverUptimeSeconds % 3600) / 60);
    return `${h}h ${m}m`;
  })();

  return (
    <div>
      <h1 style={{ marginTop: 0, marginBottom: 16 }}>Platform Health</h1>
      <div className="card" style={{ marginBottom: 16, background: "rgba(245,166,35,0.08)", border: "1px solid var(--amber)", fontSize: 13 }}>{data.note}</div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 20 }}>
        <div className="card" style={{ textAlign: "center" }}>
          <div style={{ fontSize: 20, fontWeight: 800, color: data.selfCheck.databaseConnected ? "var(--success)" : "var(--coral)" }}>
            {data.selfCheck.databaseConnected ? "Connected" : "Disconnected"}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Database (live check)</div>
        </div>
        <div className="card" style={{ textAlign: "center" }}><div style={{ fontSize: 20, fontWeight: 800 }}>{uptimeStr}</div><div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Server process uptime</div></div>
        <div className="card" style={{ textAlign: "center" }}><div style={{ fontSize: 20, fontWeight: 800 }}>{data.openIncidents}</div><div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Open incidents</div></div>
      </div>

      <div className="card">
        <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
          <input className="input" placeholder="Incident title (e.g. SMS OTP delays)" value={title} onChange={(e) => setTitle(e.target.value)} />
          <button className="btn btn-primary" onClick={openIncident}>Open incident</button>
        </div>
        {data.incidents.length === 0 ? (
          <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>No incidents logged.</div>
        ) : (
          data.incidents.map((i) => (
            <div key={i._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{i.title}</div>
                <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>{i.createdBy?.name} · {new Date(i.createdAt).toLocaleString()}</div>
              </div>
              {i.status === "resolved" ? <span className="badge badge-teal">Resolved</span> : <button className="btn btn-outline" onClick={() => resolve(i)}>Mark resolved</button>}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
