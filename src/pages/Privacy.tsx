import React, { useEffect, useState } from "react";
import PageLoading from "../ui/PageLoading";
import { adminApi } from "../api/admin";

type Req = { _id: string; requesterName: string; type: string; status: string; createdAt: string };
type RetentionCandidate = { donorId: string; userId: string; name: string; lastActiveAt: string };

export default function Privacy() {
  const [data, setData] = useState<{ requests: Req[]; completedThisMonth: number; retentionYears: number; retentionCandidates: RetentionCandidate[]; consentRates: { publicProfileVisibility: number; pushNotifications: number }; note: string } | null>(null);
  const [userId, setUserId] = useState("");
  const [type, setType] = useState<"export" | "deletion">("export");
  const [logging, setLogging] = useState(false);

  const load = () => adminApi.privacy().then((res) => setData(res.data));
  useEffect(() => { load(); }, []);

  const logRequest = async () => {
    if (!userId.trim()) return;
    setLogging(true);
    try {
      await adminApi.logDataRequest({ userId: userId.trim(), type });
      setUserId("");
      load();
    } catch (err: any) {
      alert(err?.response?.data?.message ?? "Couldn't log that request — check the User ID is correct.");
    } finally {
      setLogging(false);
    }
  };

  const logDeletionFor = async (c: RetentionCandidate) => {
    if (!window.confirm(`Log a deletion request for ${c.name}? This does NOT delete anything yet — you'll still fulfill it explicitly below.`)) return;
    await adminApi.logDataRequest({ userId: c.userId, type: "deletion" });
    load();
  };

  const fulfill = async (r: Req) => {
    if (r.type === "deletion" && !window.confirm(`This permanently deletes ${r.requesterName}'s account and donor profile. Continue?`)) return;
    try {
      await adminApi.fulfillDataRequest(r._id);
      load();
    } catch (err: any) {
      alert(err?.response?.data?.message ?? "Couldn't fulfil that request.");
    }
  };

  if (!data) return <PageLoading />;

  return (
    <div>
      <h1 style={{ marginTop: 0, marginBottom: 16 }}>Privacy & Compliance</h1>
      <div className="card" style={{ marginBottom: 16, background: "rgba(245,166,35,0.08)", border: "1px solid var(--amber)", fontSize: 13 }}>{data.note}</div>

      <div className="card" style={{ marginBottom: 16 }}>
        <strong>Log a new data subject request</strong>
        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4, marginBottom: 12 }}>
          When someone emails or calls asking to export or delete their data, record it here. Find their User ID on the Donors page.
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <input className="input" placeholder="User ID" value={userId} onChange={(e) => setUserId(e.target.value)} style={{ flex: 1 }} />
          <select className="input" value={type} onChange={(e) => setType(e.target.value as "export" | "deletion")} style={{ width: 140 }}>
            <option value="export">Export</option>
            <option value="deletion">Deletion</option>
          </select>
          <button className="btn btn-primary" onClick={logRequest} disabled={logging || !userId.trim()}>Log request</button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <strong>Retention review — past {data.retentionYears} year{data.retentionYears === 1 ? "" : "s"} inactive</strong>
        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4, marginBottom: 12 }}>
          Nothing here is auto-deleted. Change the retention window in Settings; log a deletion request for a candidate to route it through the normal fulfill flow below.
        </div>
        {data.retentionCandidates.length === 0 ? (
          <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>No donors past the retention window.</div>
        ) : data.retentionCandidates.map((c) => (
          <div key={c.donorId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{c.name}</div>
              <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>Last active {new Date(c.lastActiveAt).toLocaleDateString()}</div>
            </div>
            <button className="btn btn-outline" onClick={() => logDeletionFor(c)}>Log deletion request</button>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 16 }}>
        <div className="card">
          <strong>Data subject requests</strong>
          <div style={{ marginTop: 14 }}>
            {data.requests.length === 0 ? <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>None logged yet.</div> : data.requests.map((r) => (
              <div key={r._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{r.requesterName}</div>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>{r.type} request · {new Date(r.createdAt).toLocaleDateString()}</div>
                </div>
                {r.status === "completed" ? (
                  <span className="badge badge-teal">Completed</span>
                ) : (
                  <button className="btn btn-outline" onClick={() => fulfill(r)}>Fulfill</button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <strong>Consent rates</strong>
          <div style={{ marginTop: 14 }}>
            {[
              { label: "Public profile visibility", pct: data.consentRates.publicProfileVisibility },
              { label: "Push notifications", pct: data.consentRates.pushNotifications },
            ].map((row) => (
              <div key={row.label} style={{ marginBottom: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}><span>{row.label}</span><span>{row.pct}%</span></div>
                <div style={{ height: 6, background: "var(--surface-alt)", borderRadius: 3 }}><div style={{ height: 6, width: `${row.pct}%`, background: "var(--teal)", borderRadius: 3 }} /></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
