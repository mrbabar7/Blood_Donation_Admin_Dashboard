import React, { useEffect, useState } from "react";
import PageLoading from "../ui/PageLoading";
import { useParams, Link } from "react-router-dom";
import { adminApi } from "../api/admin";
import StatusBadge from "../components/StatusBadge";

type MatchedDonor = { _id: string; status: string; donorId?: { fullName: string; bloodType: string; district: string } };

export default function RequestDetail() {
  const { id } = useParams();
  const [request, setRequest] = useState<any>(null);
  const [matchedDonors, setMatchedDonors] = useState<MatchedDonor[]>([]);
  const [timeline, setTimeline] = useState<{ text: string; at: string }[]>([]);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");

  const load = () => {
    if (!id) return;
    adminApi.getRequest(id).then((res) => {
      setRequest(res.data.request);
      setMatchedDonors(res.data.matchedDonors);
      setTimeline(res.data.timeline);
    });
  };

  useEffect(() => { load(); }, [id]);

  const rebroadcast = async () => {
    if (!id) return;
    setSending(true);
    try {
      const res = await adminApi.rebroadcastRequest(id);
      setMessage(res.data.message);
      load();
    } finally {
      setSending(false);
    }
  };

  if (!request) return <PageLoading />;

  return (
    <div>
      <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 4 }}>
        <Link to="/requests" style={{ color: "var(--text-secondary)" }}>People · Blood Requests</Link>
      </div>
      <h1 style={{ marginTop: 0, marginBottom: 20 }}>Request #{request._id.slice(-6).toUpperCase()}</h1>

      <div className="card" style={{ background: "linear-gradient(120deg, #7A1410, #3A0A08)", marginBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <StatusBadge status={request.status} />
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 10 }}>
            {request.requestedBloodType} · Request for {request.seekerName}
          </div>
          <div style={{ fontSize: 12, opacity: 0.85, marginTop: 4 }}>
            📍 {request.seekerLocation?.city}, {request.seekerLocation?.province} · Posted {new Date(request.createdAt).toLocaleString()}
          </div>
        </div>
        <button className="btn" style={{ background: "#fff", color: "#7A1410" }} onClick={rebroadcast} disabled={sending}>
          {sending ? "Sending…" : "Re-broadcast"}
        </button>
      </div>
      {message && <div style={{ color: "var(--teal)", fontSize: 13, marginBottom: 16 }}>{message}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 16 }}>
        <div className="card">
          <strong>Matched & notified donors</strong>
          <div style={{ marginTop: 14 }}>
            {matchedDonors.length === 0 ? (
              <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>No donors matched yet.</div>
            ) : (
              matchedDonors.map((m) => (
                <div key={m._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{m.donorId?.fullName ?? "Unknown donor"}</div>
                    <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>{m.donorId?.district}</div>
                  </div>
                  <StatusBadge status={m.status} />
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card">
          <strong>Request timeline</strong>
          <div style={{ marginTop: 14 }}>
            {timeline.map((t, i) => (
              <div key={i} style={{ paddingBottom: 14, marginBottom: 14, borderBottom: i < timeline.length - 1 ? "1px solid var(--border)" : "none" }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{t.text}</div>
                <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>{new Date(t.at).toLocaleString()}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
