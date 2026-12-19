import React, { useEffect, useState } from "react";
import PageLoading from "../ui/PageLoading";
import { useParams, Link } from "react-router-dom";
import { adminApi } from "../api/admin";
import StatusBadge from "../components/StatusBadge";

type Donor = {
  _id: string; fullName: string; bloodType: string; district: string; province: string;
  livesSaved: number; rating: number; isSuspended: boolean; isFlagged: boolean; flagReason: string;
  appearsInPublicSearch: boolean; pushNotificationsEnabled: boolean; isAvailable: boolean; createdAt: string;
};

export default function DonorDetail() {
  const { id } = useParams();
  const [donor, setDonor] = useState<Donor | null>(null);
  const [timeline, setTimeline] = useState<{ text: string; at: string }[]>([]);
  const [daysSinceLast, setDaysSinceLast] = useState<number | null>(null);
  const [flagReason, setFlagReason] = useState("");
  const [showFlagInput, setShowFlagInput] = useState(false);

  const load = () => {
    if (!id) return;
    adminApi.getDonor(id).then((res) => {
      setDonor(res.data.donor);
      setTimeline(res.data.timeline);
      setDaysSinceLast(res.data.daysSinceLast);
    });
  };

  useEffect(() => { load(); }, [id]);

  const toggle = async (field: string, value: boolean) => {
    if (!id) return;
    await adminApi.updateDonorControls(id, { [field]: value });
    load();
  };

  const suspend = async () => { if (id) { await adminApi.suspendDonor(id); load(); } };
  const reinstate = async () => { if (id) { await adminApi.reinstateDonor(id); load(); } };
  const flag = async () => { if (id) { await adminApi.flagDonor(id, flagReason); setShowFlagInput(false); setFlagReason(""); load(); } };

  if (!donor) return <PageLoading />;

  return (
    <div>
      <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 4 }}>
        <Link to="/donors" style={{ color: "var(--text-secondary)" }}>People · Donors</Link>
      </div>
      <h1 style={{ marginTop: 0, marginBottom: 20 }}>{donor.fullName}</h1>

      <div className="card" style={{ background: "linear-gradient(120deg, var(--indigo), var(--teal))", marginBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{ fontSize: 12, opacity: 0.85 }}>ID #{donor._id.slice(-6).toUpperCase()} · {donor.district}, {donor.province} · Joined {new Date(donor.createdAt).toLocaleDateString()}</div>
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>{donor.fullName}</div>
          <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
            <span className="badge" style={{ background: "rgba(255,255,255,0.22)", color: "#fff" }}>{donor.bloodType}</span>
            {donor.isFlagged ? <StatusBadge status="flagged" /> : donor.isSuspended ? <StatusBadge status="suspended" /> : <StatusBadge status="verified" />}
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, marginBottom: 20 }}>
        <div className="card" style={{ textAlign: "center" }}><div style={{ fontSize: 22, fontWeight: 800 }}>{donor.livesSaved}</div><div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Donations</div></div>
        <div className="card" style={{ textAlign: "center" }}><div style={{ fontSize: 22, fontWeight: 800 }}>{donor.rating?.toFixed(1) ?? "—"}★</div><div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Rating</div></div>
        <div className="card" style={{ textAlign: "center" }}><div style={{ fontSize: 22, fontWeight: 800 }}>{daysSinceLast != null ? `${daysSinceLast}d` : "—"}</div><div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Since last</div></div>
        <div className="card" style={{ textAlign: "center" }}><div style={{ fontSize: 22, fontWeight: 800 }}>{donor.isAvailable ? "Yes" : "No"}</div><div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Eligible now</div></div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div className="card">
          <strong>Activity timeline</strong>
          <div style={{ marginTop: 14 }}>
            {timeline.length === 0 ? (
              <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>No activity logged yet.</div>
            ) : (
              timeline.map((t, i) => (
                <div key={i} style={{ paddingBottom: 14, marginBottom: 14, borderBottom: i < timeline.length - 1 ? "1px solid var(--border)" : "none" }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{t.text}</div>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>{new Date(t.at).toLocaleString()}</div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card">
          <strong>Account controls</strong>
          <div style={{ marginTop: 14 }}>
            {[
              { key: "appearsInPublicSearch", label: "Appears in public search", value: donor.appearsInPublicSearch },
              { key: "pushNotificationsEnabled", label: "Push notifications enabled", value: donor.pushNotificationsEnabled },
              { key: "isAvailable", label: "Eligible to donate right now", value: donor.isAvailable },
            ].map((row) => (
              <label key={row.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border)", cursor: "pointer" }}>
                <span style={{ fontSize: 13 }}>{row.label}</span>
                <input type="checkbox" checked={row.value} onChange={(e) => toggle(row.key, e.target.checked)} />
              </label>
            ))}
          </div>

          {donor.isFlagged && (
            <div style={{ marginTop: 12, fontSize: 12, color: "var(--coral-light)" }}>Flagged: {donor.flagReason}</div>
          )}

          <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
            {!showFlagInput ? (
              <button className="btn btn-outline" onClick={() => setShowFlagInput(true)}>Flag account</button>
            ) : (
              <div style={{ display: "flex", gap: 8, flex: 1 }}>
                <input className="input" placeholder="Reason…" value={flagReason} onChange={(e) => setFlagReason(e.target.value)} />
                <button className="btn btn-outline" onClick={flag}>Save</button>
              </div>
            )}
            {donor.isSuspended ? (
              <button className="btn btn-primary" onClick={reinstate}>Reinstate</button>
            ) : (
              <button className="btn btn-danger" onClick={suspend}>Suspend</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
