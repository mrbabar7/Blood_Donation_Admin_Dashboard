import React, { useEffect, useState } from "react";
import { adminApi } from "../api/admin";

type Backup = { _id: string; type: string; status: string; triggeredBy: { name: string } | null; createdAt: string; errorMessage: string };

export default function Backups() {
  const [backups, setBackups] = useState<Backup[]>([]);
  const [note, setNote] = useState("");
  const [triggering, setTriggering] = useState(false);

  const load = () => adminApi.listBackups().then((res) => { setBackups(res.data.backups); setNote(res.data.note); });
  useEffect(() => { load(); }, []);

  const trigger = async () => {
    setTriggering(true);
    try {
      await adminApi.triggerBackup();
      setTimeout(load, 2000); // give the async mongodump process a moment
    } finally {
      setTriggering(false);
    }
  };

  return (
    <div>
      <h1 style={{ marginTop: 0, marginBottom: 16 }}>Backups & Recovery</h1>
      <div className="card" style={{ marginBottom: 16, background: "rgba(245,166,35,0.08)", border: "1px solid var(--amber)", fontSize: 13 }}>{note}</div>

      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 16 }}>
        <button className="btn btn-primary" onClick={trigger} disabled={triggering}>{triggering ? "Starting…" : "Trigger manual backup"}</button>
      </div>

      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <table>
          <thead><tr><th>Type</th><th>Status</th><th>Triggered by</th><th>When</th></tr></thead>
          <tbody>
            {backups.length === 0 ? (
              <tr><td colSpan={4} style={{ padding: 20, color: "var(--text-secondary)" }}>No backups triggered yet.</td></tr>
            ) : (
              backups.map((b) => (
                <tr key={b._id}>
                  <td style={{ textTransform: "capitalize" }}>{b.type}</td>
                  <td>
                    <span className={`badge ${b.status === "completed" ? "badge-teal" : b.status === "failed" ? "badge-coral" : "badge-amber"}`}>{b.status}</span>
                    {b.status === "failed" && <div style={{ fontSize: 11, color: "var(--coral-light)", marginTop: 4 }}>{b.errorMessage}</div>}
                  </td>
                  <td>{b.triggeredBy?.name ?? "—"}</td>
                  <td style={{ color: "var(--text-secondary)", fontSize: 12 }}>{new Date(b.createdAt).toLocaleString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
