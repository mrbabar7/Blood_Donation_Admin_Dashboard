import React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import PageLoading from "../ui/PageLoading";
import { Empty, useLoad } from "../ui/kit";
import { methodName, pktDeadline, V2StatusBadge, type V2Row } from "../components/LifecycleRequestsPanel";

// One request card, read-only: the card, its parent request, the Units, every card on
// the request and the full event timeline. A request made before the Request Lifecycle
// has no parent request: only the card and its recorded steps are shown.
type TimelineItem = { at: string; pkt: { pktDate: string; pktTime: string } | null; type: string; text: string; actorRole: string; finalName: string | null };
type Detail = {
  request: V2Row;
  case: { id: string; status: string } | null;
  parent: { id: string; method: string; bloodGroup: string; notes: string; createdAt: string; unitsTotal?: number } | null;
  /** Streak only: the Parent Campaign (status, shared deadline, its own timeline). */
  campaign?: Campaign | null;
  /** Appointment only: the date and its fixed PKT times (FD 10). */
  appointment?: { date: string; cutoff: string; chooseOpensAt: string; dateEnd: string; multiUnit: boolean } | null;
  units: { id: string; index: number; state: string; committedCardId: string | null; attempts: number; filledAt: string | null; removedAt?: string | null; offerUntil?: string | null }[];
  cards: (V2Row & { timeline: TimelineItem[] })[];
  timeline: TimelineItem[];
};

type Campaign = {
  status: string;
  cd: string | null;
  unlimited: boolean;
  decisionDueAt: string | null;
  endedAt: string | null;
  endedBy: string | null;
  finalAt: string | null;
  completedUnits: number;
  timeline: TimelineItem[];
};

const CAMPAIGN_STATUS: Record<string, string> = {
  active: "Campaign Active",
  awaiting_decision: "Campaign Awaiting Seeker Decision",
  closing: "Campaign Closing",
  fulfilled: "Campaign Fulfilled",
  partially_fulfilled: "Campaign Partially Fulfilled",
  not_fulfilled: "Campaign Not Fulfilled",
};
const pkt = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(Date.parse(iso) + 5 * 3600 * 1000);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} PKT`;
};

const when = (t: TimelineItem) => (t.pkt ? `${t.pkt.pktDate} ${t.pkt.pktTime} PKT` : new Date(t.at).toLocaleString());

export default function LifecycleRequestDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const detail = useLoad<Detail>(() => adminApi.getV2Request(String(id)).then((r) => r.data), [id]);
  useLiveRefresh("requests", detail.reload);
  if (detail.loading && !detail.data) return <PageLoading />;
  if (detail.error || !detail.data) return <Empty icon="alert" title="Couldn't load this request" hint={detail.error} action={<button className="btn btn-outline" onClick={detail.reload}>Try again</button>} />;
  const { request: r, parent, units, cards, timeline, case: adminCase, campaign, appointment } = detail.data;
  const earlier = r.engine === "earlier";
  const live = units.filter((u) => !u.removedAt && u.state !== "removed");

  return (
    <div>
      <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 4 }}>
        <Link to="/requests" style={{ color: "var(--text-secondary)" }}>People · Blood Requests</Link>
      </div>
      <h1 style={{ marginTop: 0, marginBottom: 20 }}>Card #{r.id.slice(-6).toUpperCase()}</h1>

      <div className="card" style={{ marginBottom: 16, display: "flex", gap: 24, flexWrap: "wrap", alignItems: "center" }}>
        <div><V2StatusBadge row={r} />{r.label ? <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>{r.label.name}</div> : null}</div>
        <div><div className="muted" style={{ fontSize: 12 }}>Method</div><div style={{ textTransform: "capitalize", fontWeight: 600 }}>{methodName(r)}</div></div>
        <div><div className="muted" style={{ fontSize: 12 }}>Blood group</div><span className="blood">{r.bloodGroup}</span></div>
        <div><div className="muted" style={{ fontSize: 12 }}>Seeker</div><div style={{ fontWeight: 600 }}>{r.seeker.name || "—"}{r.city ? ` · ${r.city}` : ""}</div></div>
        <div><div className="muted" style={{ fontSize: 12 }}>Donor</div><div style={{ fontWeight: 600 }}>{r.donor.name || "—"}</div></div>
        <div><div className="muted" style={{ fontSize: 12 }}>Deadline</div><div className="num">{pktDeadline(r)}</div></div>
        {r.needsAttentionAt && <div><div className="muted" style={{ fontSize: 12 }}>Needs Attention since</div><div>{new Date(r.needsAttentionAt).toLocaleString()}</div></div>}
        {adminCase && <div><Link className="btn btn-outline btn-sm" to={`/cases/${adminCase.id}`}>{adminCase.status === "open" ? "Open the Admin case" : "View the Admin case"}</Link></div>}
        {r.final && <div><div className="muted" style={{ fontSize: 12 }}>Ended</div><div>{r.final.at ? new Date(r.final.at).toLocaleString() : "—"}{r.final.by ? ` · by ${r.final.by}` : ""}</div></div>}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 16 }}>
        <div className="card">
          <strong>Timeline</strong>
          <div style={{ marginTop: 14 }}>
            {timeline.length === 0 ? <div className="muted" style={{ fontSize: 13 }}>No events recorded.</div> : timeline.map((t, i) => (
              <div key={i} style={{ paddingBottom: 12, marginBottom: 12, borderBottom: i < timeline.length - 1 ? "1px solid var(--border)" : "none" }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{t.text}{t.finalName ? ` → ${t.finalName}` : ""}</div>
                <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>{when(t)} · {t.actorRole}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          {earlier ? (
            <div className="card">
              <strong>Earlier request</strong>
              <div className="muted" style={{ fontSize: 13, marginTop: 10 }}>Made before the current request flow. It is closed and kept as history.</div>
            </div>
          ) : (
          <div className="card">
            <strong>Request</strong>
            {parent ? (
              <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 12px", margin: "12px 0 0", fontSize: 13 }}>
                <dt className="muted">Method</dt><dd style={{ margin: 0, textTransform: "capitalize" }}>{parent.method}</dd>
                <dt className="muted">Notes</dt><dd style={{ margin: 0 }}>{parent.notes || <span className="faint">—</span>}</dd>
                <dt className="muted">Units</dt><dd style={{ margin: 0 }}>{live.map((u, i) => `Unit ${i + 1}: ${u.state.replace(/_/g, " ")} (${u.attempts} donor${u.attempts === 1 ? "" : "s"} tried)`).join(" · ") || "—"}</dd>
                {units.length > live.length ? <><dt className="muted">Removed</dt><dd style={{ margin: 0 }}>{units.length - live.length} Unit{units.length - live.length === 1 ? "" : "s"} removed by Adjust Units</dd></> : null}
              </dl>
            ) : <div className="muted" style={{ fontSize: 13, marginTop: 10 }}>No parent request found.</div>}
          </div>
          )}

          {appointment ? (
            <div className="card" data-testid="v2-appointment">
              <strong>Appointment</strong>
              <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 12px", margin: "12px 0 0", fontSize: 13 }}>
                <dt className="muted">Date</dt><dd style={{ margin: 0, fontWeight: 600 }}>{appointment.date}</dd>
                <dt className="muted">Units</dt><dd style={{ margin: 0 }}>{appointment.multiUnit ? `${live.length} (one donor per unit at a time)` : "1 (several candidates allowed)"}</dd>
                <dt className="muted">Choose opens</dt><dd style={{ margin: 0 }} className="num">{pkt(appointment.chooseOpensAt)}</dd>
                <dt className="muted">Cutoff</dt><dd style={{ margin: 0 }} className="num">{pkt(appointment.cutoff)}</dd>
                <dt className="muted">Date ends</dt><dd style={{ margin: 0 }} className="num">{pkt(appointment.dateEnd)}</dd>
              </dl>
            </div>
          ) : null}

          {campaign ? (
            <div className="card" data-testid="v2-campaign">
              <strong>Streak campaign</strong>
              <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 12px", margin: "12px 0 0", fontSize: 13 }}>
                <dt className="muted">Status</dt><dd style={{ margin: 0, fontWeight: 600 }}>{CAMPAIGN_STATUS[campaign.status] ?? campaign.status}</dd>
                <dt className="muted">Progress</dt><dd style={{ margin: 0 }}>{campaign.completedUnits} of {live.length} Units completed</dd>
                <dt className="muted">Deadline</dt><dd style={{ margin: 0 }} className="num">{campaign.unlimited ? "Unlimited (check-in every 72h)" : pkt(campaign.cd)}</dd>
                {campaign.decisionDueAt ? <><dt className="muted">Decision due</dt><dd style={{ margin: 0 }} className="num">{pkt(campaign.decisionDueAt)}</dd></> : null}
                {campaign.endedAt ? <><dt className="muted">Ended</dt><dd style={{ margin: 0 }}>{pkt(campaign.endedAt)}{campaign.endedBy ? ` · ${campaign.endedBy.replace(/_/g, " ")}` : ""}</dd></> : null}
                {campaign.finalAt ? <><dt className="muted">Final</dt><dd style={{ margin: 0 }}>{pkt(campaign.finalAt)}</dd></> : null}
              </dl>
              <div style={{ marginTop: 12 }}>
                {campaign.timeline.length === 0 ? <div className="muted" style={{ fontSize: 13 }}>No campaign events.</div> : campaign.timeline.map((t, i) => (
                  <div key={i} style={{ padding: "6px 0", borderBottom: i < campaign.timeline.length - 1 ? "1px solid var(--border)" : "none" }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t.text}</div>
                    <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>{when(t)} · {t.actorRole}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {earlier ? null : (
          <div className="card">
            <strong>Cards on this request</strong>
            <div style={{ marginTop: 12 }}>
              {cards.map((c) => (
                <div key={c.id} className={c.id === r.id ? "" : "clickable"} onClick={() => c.id !== r.id && navigate(`/requests/${c.id}`)}
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid var(--border)", gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{c.donor.name || "Donor"} {c.id === r.id ? <span className="faint">(this card)</span> : null}</div>
                    <div className="faint" style={{ fontSize: 11.5 }}>#{c.id.slice(-6).toUpperCase()} · {c.timeline.length} events</div>
                  </div>
                  <V2StatusBadge row={c} />
                </div>
              ))}
            </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
}
