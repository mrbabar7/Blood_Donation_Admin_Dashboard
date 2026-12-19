import React, { useEffect, useState } from "react";
import { adminApi } from "../api/admin";

type LogEntry = { _id: string; action: string; actorName: string; category: string; createdAt: string };

const categories = ["all", "verification", "donors", "content", "broadcast", "platform", "security", "requests"];

export default function AuditLogPage() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [category, setCategory] = useState("all");

  useEffect(() => {
    adminApi.auditLog({ category: category === "all" ? undefined : category, limit: 100 }).then((res) => setLogs(res.data.logs));
  }, [category]);

  return (
    <div>
      <h1 style={{ marginTop: 0, marginBottom: 16 }}>Audit Log</h1>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {categories.map((c) => (
          <button key={c} className={`btn ${category === c ? "btn-primary" : "btn-outline"}`} onClick={() => setCategory(c)} style={{ textTransform: "capitalize" }}>{c}</button>
        ))}
      </div>

      <div className="card" style={{ padding: 0, overflow: "hidden", marginBottom: 16 }}>
        <table>
          <thead><tr><th>Action</th><th>By</th><th>Category</th><th>When</th></tr></thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l._id}>
                <td>{l.action}</td>
                <td>{l.actorName}</td>
                <td><span className="badge badge-muted">{l.category}</span></td>
                <td style={{ color: "var(--text-secondary)", fontSize: 12 }}>{new Date(l.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
        Every admin action shown here is a real, permanent record — written the moment it happened, never edited or deleted by any admin route.
      </div>
    </div>
  );
}
