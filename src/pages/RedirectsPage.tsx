import React, { useEffect, useState } from "react";
import { adminApi } from "../api/admin";

type Redirect = { _id: string; from: string; to: string; type: number; hits: number };
type NotFound = { _id: string; url: string; hits: number; lastSeenAt: string };

export default function RedirectsPage() {
  const [redirects, setRedirects] = useState<Redirect[]>([]);
  const [notFound, setNotFound] = useState<NotFound[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const load = () => adminApi.listRedirects().then((res) => { setRedirects(res.data.redirects); setNotFound(res.data.notFound); });
  useEffect(() => { load(); }, []);

  const create = async (fromPath?: string) => {
    const f = fromPath ?? from;
    if (!f || !to) return;
    await adminApi.createRedirect({ from: f, to, type: 301 });
    setFrom(""); setTo("");
    load();
  };

  const remove = async (r: Redirect) => { await adminApi.deleteRedirect(r._id); load(); };

  return (
    <div>
      <h1 style={{ marginTop: 0, marginBottom: 16 }}>Redirects & 404s</h1>

      <div className="card" style={{ marginBottom: 16, display: "flex", gap: 10 }}>
        <input className="input" placeholder="From (e.g. /donate)" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input className="input" placeholder="To (e.g. /register-donor)" value={to} onChange={(e) => setTo(e.target.value)} />
        <button className="btn btn-primary" onClick={() => create()}>Add redirect</button>
      </div>

      <div className="card" style={{ padding: 0, overflow: "hidden", marginBottom: 20 }}>
        <table>
          <thead><tr><th>From</th><th>To</th><th>Type</th><th>Hits</th><th></th></tr></thead>
          <tbody>
            {redirects.map((r) => (
              <tr key={r._id}>
                <td>{r.from}</td><td>{r.to}</td><td>{r.type} {r.type === 301 ? "Permanent" : "Temporary"}</td><td>{r.hits}</td>
                <td><button className="btn btn-ghost" onClick={() => remove(r)}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <strong>Recent 404s</strong>
        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 14 }}>
          Logged automatically, live, by the backend's real 404 handler — genuine broken-link data.
        </div>
        {notFound.length === 0 ? (
          <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>No 404s logged yet.</div>
        ) : (
          notFound.map((n) => (
            <div key={n._id} style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
              <div>
                <div style={{ fontSize: 13 }}>{n.url}</div>
                <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>{n.hits} hits · last seen {new Date(n.lastSeenAt).toLocaleDateString()}</div>
              </div>
              <button className="btn btn-outline" onClick={() => { setFrom(n.url); setTo(""); }}>Create redirect</button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
