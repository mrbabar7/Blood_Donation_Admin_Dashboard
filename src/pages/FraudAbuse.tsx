import React, { useEffect, useState } from "react";
import PageLoading from "../ui/PageLoading";
import { adminApi } from "../api/admin";

type DupGroup = { _id: string; count: number; donors: { id: string; name: string }[] };
type NoShow = { id: string; donorName: string; bloodType: string; acceptedAt: string };
type Flagged = { _id: string; fullName: string; flagReason: string; district: string };

export default function FraudAbuse() {
  const [data, setData] = useState<{ duplicatePhoneGroups: DupGroup[]; possibleNoShows: NoShow[]; flaggedDonors: Flagged[]; note: string } | null>(null);

  const load = () => adminApi.fraud().then((res) => setData(res.data));
  useEffect(() => { load(); }, []);

  const merge = async (g: DupGroup) => {
    if (g.donors.length < 2) return;
    const [keep, ...rest] = g.donors;
    if (!window.confirm(`Merge ${rest.map((d) => d.name).join(", ")} into ${keep.name}? This deletes the duplicate account(s).`)) return;
    for (const r of rest) await adminApi.mergeDonors(keep.id, r.id);
    load();
  };

  if (!data) return <PageLoading />;

  return (
    <div>
      <h1 style={{ marginTop: 0, marginBottom: 16 }}>Fraud & Abuse</h1>
      <div className="card" style={{ marginBottom: 16, background: "rgba(245,166,35,0.08)", border: "1px solid var(--amber)", fontSize: 13 }}>{data.note}</div>

      <div className="card" style={{ marginBottom: 16 }}>
        <strong>Duplicate phone numbers</strong>
        <div style={{ marginTop: 14 }}>
          {data.duplicatePhoneGroups.length === 0 ? <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>None found. 🎉</div> : data.duplicatePhoneGroups.map((g) => (
            <div key={g._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
              <div style={{ fontSize: 13 }}>{g.donors.map((d) => d.name).join(" · ")} <span style={{ color: "var(--text-secondary)" }}>({g._id})</span></div>
              <button className="btn btn-outline" onClick={() => merge(g)}>Merge</button>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <strong>Possible no-shows</strong>
        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 6, marginBottom: 10 }}>Accepted 48h+ ago, still not marked completed</div>
        {data.possibleNoShows.length === 0 ? <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>None right now.</div> : data.possibleNoShows.map((n) => (
          <div key={n.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)", fontSize: 13 }}>
            {n.donorName} — {n.bloodType} accepted {new Date(n.acceptedAt).toLocaleDateString()}
          </div>
        ))}
      </div>

      <div className="card">
        <strong>Flagged donors</strong>
        {data.flaggedDonors.length === 0 ? <div style={{ color: "var(--text-secondary)", fontSize: 13, marginTop: 10 }}>None flagged.</div> : data.flaggedDonors.map((f) => (
          <div key={f._id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)", fontSize: 13 }}>
            {f.fullName} ({f.district}) — {f.flagReason}
          </div>
        ))}
      </div>
    </div>
  );
}
