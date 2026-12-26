import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { Empty, PageHeader, SkeletonRows, Stat, useLoad } from "../ui/kit";
import { fmtDate, timeAgo } from "../ui/format";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useConfirm, useToast } from "../ui/overlays";
import { errMsg } from "../ui/format";
import { OversightActions, RequestLink, StandingBadge, StopModal, Suspension } from "../components/OrganizationStanding";
import { DECLINE_LABEL, RES_STATUS, minutes } from "./BloodBankOversight";

// One verified blood bank for the admin team (F9): standing, branches and licences, what
// the public sees, stock, team, requests, the last 30 days and the activity feed.
// Suspending, reinstating and pausing a branch need their own permission. Opening it is audited.
type Pause = { at: string; reason: string; by?: string | null; stopCollections?: boolean } | null;
type Branch = {
  paused?: boolean; pausedByOwner?: Pause; pausedByPlatform?: Pause;
  id: string; name: string; isMain: boolean; status: string; city: string; fullAddress: string; phone: string; location: { latitude: number; longitude: number } | null;
  licence: { number: string; expiryDate: string; daysLeft: number }; listed: boolean; hiddenReason: string; listingId: string | null;
  stock: { bloodGroup: string; level: string }[]; stockUpdatedAt: string | null; hasUnits: boolean; unitsByGroup: Record<string, number>; closedReason: string;
};
type Detail = {
  newBloodBank?: boolean;
  organization: { id: string; applicationId: string; name: string; legalName: string; legalForm: string; registrationNumber: string; province: string; status: string; standing?: string; verifiedAt: string | null; suspension: Suspension | null };
  branches: Branch[];
  team: { id: string; name: string; email: string; phone: string; role: string; branchIds: string[]; since: string }[];
  requests: { id: string; type: string; status: string; open: boolean; createdAt: string }[];
  reservations30d: { byStatus: Record<string, number>; medianAnswerMinutes: number | null };
  stock30d: { type: string; reason: string; units: number }[];
  activity: { id: string; type: string; actorName: string; actorType: string; at: string; data: Record<string, any> }[];
};

const ROLE: Record<string, string> = { owner: "Owner", manager: "Manager", inventory_officer: "Inventory officer", front_desk: "Front desk" };
const LEVEL: Record<string, { label: string; cls: string }> = { high: { label: "Good", cls: "badge-success" }, medium: { label: "Some", cls: "badge-teal" }, low: { label: "Low", cls: "badge-amber" }, none: { label: "Out", cls: "badge-coral" } };
const GROUPS = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];
const REQ: Record<string, string> = { licence_renewal: "Licence renewal", ownership_transfer: "Ownership transfer", new_branch: "New branch" };
const activityText = (a: Detail["activity"][number]) => {
  const d = a.data || {};
  const who = a.actorName || (a.actorType === "admin" ? "Our team" : "");
  const t = a.type.replace(/_/g, " ");
  const what = d.bloodGroup ? ` · ${d.units ?? ""} ${d.bloodGroup}` : d.name ? ` · ${d.name}` : "";
  return `${who ? `${who}: ` : ""}${t}${what}`;
};

export default function BloodBankOversightDetail() {
  const { id = "" } = useParams();
  const load = useLoad<Detail>(() => adminApi.orgOversightDetail(id).then((r) => r.data), [id]);
  const { admin, hasPermission } = useAdminAuth();
  const { confirm } = useConfirm();
  const toast = useToast();
  const [pausing, setPausing] = useState<Branch | null>(null);
  const [busy, setBusy] = useState(false);
  const d = load.data;
  if (load.loading && !d) return <div className="card"><SkeletonRows rows={6} cols={4} /></div>;
  if (load.error || !d) return <Empty icon="alert" title="Couldn't load this blood bank" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />;
  const o = d.organization;
  const mayPause = !!d.newBloodBank && hasPermission("suspend_organizations") && ["verified", "suspended"].includes(o.status);
  const change = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await fn(); toast.success(done); setPausing(null); load.reload(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const resume = async (b: Branch) => {
    if (await confirm({ title: `Resume ${b.name}?`, message: b.pausedByOwner ? "The bank paused this branch as well, so it stays closed until they resume it too." : "It is shown again and can take requests.", confirmLabel: "Resume" })) change(() => adminApi.resumeBranch(o.id, b.id), "Branch resumed");
  };
  const branchName = (bid: string) => d.branches.find((b) => b.id === bid)?.name || "A branch";
  const res = d.reservations30d.byStatus;
  const received = Object.values(res).reduce((a, n) => a + n, 0);
  const out = (type: string) => d.stock30d.filter((x) => x.type === type).reduce((a, x) => a + x.units, 0);

  return (
    <div>
      <div className="faint" style={{ marginBottom: 6 }}><Link to="/blood-banks">Verified blood banks</Link> / {o.name}</div>
      <PageHeader
        title={o.name}
        subtitle={`${o.legalName} · ${o.province}${o.registrationNumber ? ` · Reg. ${o.registrationNumber}` : ""}${o.verifiedAt ? ` · Verified ${fmtDate(o.verifiedAt)}` : ""}`}
        actions={<><StandingBadge standing={o.standing} status={o.status} /><OversightActions org={o} collections={!!d.newBloodBank} onDone={load.reload} /></>}
      />
      {o.status === "suspended" && o.suspension && (
        <div className="card" style={{ borderColor: "var(--crimson)", marginBottom: 16 }}>
          <strong style={{ color: "var(--crimson)" }}>Suspended</strong> {o.suspension.at ? `since ${fmtDate(o.suspension.at)}` : ""}
          <div className="muted" style={{ marginTop: 4 }}>{o.suspension.reason}</div>
          {o.suspension.stopCollections && <div style={{ marginTop: 4, fontSize: 13 }}>Blood already held can't be collected either.</div>}
        </div>
      )}
      {o.standing === "licence_expired" && o.status !== "suspended" && (
        <div className="card" style={{ marginBottom: 16, fontSize: 13.5 }}><strong>Licence expired.</strong> The licence of every branch has expired, so it is hidden and takes no requests. It ends when a licence renewal is approved.</div>
      )}

      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", marginBottom: 16 }}>
        <Stat label="Reservations, 30 days" value={received} hint={res.fulfilled ? `${res.fulfilled} handed over` : undefined} />
        <Stat label="Median time to answer" value={minutes(d.reservations30d.medianAnswerMinutes)} tone={d.reservations30d.medianAnswerMinutes != null && d.reservations30d.medianAnswerMinutes > 120 ? "hot" : undefined} />
        <Stat label="Expired, 30 days" value={res.expired || 0} tone={res.expired ? "warn" : undefined} hint="Unanswered or not collected" />
        <Stat label="Units issued / discarded / expired" value={`${out("issued")} / ${out("discarded")} / ${out("expired")}`} />
      </div>

      <h3 style={{ margin: "18px 0 8px" }}>Branches</h3>
      {d.branches.map((b) => (
        <div key={b.id} className="card" style={{ marginBottom: 12 }}>
          <div className="row" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <div>
              <strong>{b.name}</strong>{b.isMain && <span className="badge badge-muted" style={{ marginLeft: 6 }}>Main</span>}
              <div className="muted" style={{ fontSize: 13 }}>{b.fullAddress}, {b.city} · {b.phone}</div>
              <div className="muted" style={{ fontSize: 13, color: b.licence.daysLeft <= 30 ? "var(--crimson)" : undefined }}>
                Licence {b.licence.number}, {b.licence.daysLeft <= 0 ? "expired" : "valid until"} {b.licence.expiryDate}
              </div>
            </div>
            <div>
              {b.status === "closed" ? <span className="badge badge-muted">Closed{b.closedReason ? `: ${b.closedReason}` : ""}</span>
                : b.listed ? <span className="badge badge-success">Listed</span>
                : <span className="badge badge-amber">Hidden{b.hiddenReason ? `: ${b.hiddenReason}` : ""}</span>}
              {b.location && <a className="btn btn-ghost" style={{ marginLeft: 6 }} href={`https://www.google.com/maps?q=${b.location.latitude},${b.location.longitude}`} target="_blank" rel="noreferrer">Map</a>}
              {mayPause && b.status === "active" && !b.pausedByPlatform && <button className="btn btn-outline btn-sm" style={{ marginLeft: 6 }} disabled={busy} onClick={() => setPausing(b)}>Pause branch</button>}
              {mayPause && b.status === "active" && b.pausedByPlatform && String(b.pausedByPlatform.by) !== String(admin?.id) && <button className="btn btn-primary btn-sm" style={{ marginLeft: 6 }} disabled={busy} onClick={() => resume(b)}>Resume branch</button>}
            </div>
          </div>
          {b.pausedByPlatform && (
            <div style={{ fontSize: 13, marginTop: 8 }}><strong>Paused by the platform</strong> {fmtDate(b.pausedByPlatform.at, true)}: {b.pausedByPlatform.reason}{b.pausedByPlatform.stopCollections ? ". Blood already held can't be collected either" : ""}.
              {mayPause && String(b.pausedByPlatform.by) === String(admin?.id) && <span className="muted"> You paused it, so a colleague has to resume it.</span>}</div>
          )}
          {b.pausedByOwner && <div style={{ fontSize: 13, marginTop: 8 }}><strong>Paused by the bank</strong> {fmtDate(b.pausedByOwner.at, true)}{b.pausedByOwner.reason ? `: ${b.pausedByOwner.reason}` : ""}</div>}
          {b.status !== "closed" && (
            <>
              <div className="row" style={{ gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                {GROUPS.map((g) => {
                  const lvl = b.stock.find((s) => s.bloodGroup === g)?.level || "none";
                  const L = LEVEL[lvl] || LEVEL.none;
                  return <span key={g} className={`badge ${L.cls}`}>{g} {L.label}{b.hasUnits ? ` · ${b.unitsByGroup[g] || 0}` : ""}</span>;
                })}
              </div>
              <div className="faint" style={{ fontSize: 12, marginTop: 6 }}>
                {b.hasUnits ? "Levels follow the units recorded in the branch inventory." : "Levels set by hand; this branch doesn't record units yet."}
                {" "}{b.stockUpdatedAt ? `Updated ${timeAgo(b.stockUpdatedAt)}.` : "Never updated."}
              </div>
            </>
          )}
        </div>
      ))}

      <StopModal open={!!pausing} title={`Pause ${pausing?.name || ""}?`} message="This branch is hidden and takes no new requests. Other branches go on. The bank is told." confirmLabel="Pause branch" collections busy={busy}
        onClose={() => setPausing(null)} onSubmit={(body) => pausing && change(() => adminApi.pauseBranch(o.id, pausing.id, body), "Branch paused")} />

      <div className="grid grid-stack" style={{ gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 8 }}>
        <div className="card">
          <strong>Team ({d.team.length})</strong>
          <table className="table" style={{ marginTop: 8 }}>
            <tbody>
              {d.team.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}<div className="faint" style={{ fontSize: 12 }}>{[m.email, m.phone].filter(Boolean).join(" · ")}</div></td>
                  <td>{ROLE[m.role] || m.role}<div className="faint" style={{ fontSize: 12 }}>{m.branchIds.length ? m.branchIds.map(branchName).join(", ") : "All branches"}</div></td>
                  <td className="faint" style={{ fontSize: 12 }}>Since {fmtDate(m.since)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {d.requests.length > 0 && (
            <>
              <strong style={{ display: "block", marginTop: 14 }}>Requests</strong>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                {d.requests.map((r) => (
                  <li key={r.id}><RequestLink id={r.id}>{REQ[r.type] || r.type}</RequestLink> · {r.status.replace(/_/g, " ")} · {timeAgo(r.createdAt)}</li>
                ))}
              </ul>
            </>
          )}
          {d.stock30d.some((x) => x.type === "discarded") && (
            <>
              <strong style={{ display: "block", marginTop: 14 }}>Discarded in 30 days</strong>
              <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                {d.stock30d.filter((x) => x.type === "discarded").map((x) => <span key={x.reason} className="badge badge-muted">{x.reason.replace(/_/g, " ") || "not given"}: {x.units}</span>)}
              </div>
            </>
          )}
          {Object.keys(res).length > 0 && (
            <>
              <strong style={{ display: "block", marginTop: 14 }}>Reservations in 30 days</strong>
              <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                {Object.entries(res).map(([k, n]) => <span key={k} className={`badge ${(RES_STATUS[k] || { cls: "badge-muted" }).cls}`}>{(RES_STATUS[k] || { label: k }).label}: {n}</span>)}
              </div>
              <div style={{ marginTop: 8 }}><Link to={`/blood-banks?tab=reservations`}>See reservations</Link></div>
            </>
          )}
        </div>
        <div className="card">
          <strong>Activity</strong>
          {d.activity.length === 0 ? <div className="faint" style={{ marginTop: 8 }}>Nothing yet.</div> : (
            <ul style={{ listStyle: "none", padding: 0, margin: "8px 0 0" }}>
              {d.activity.map((a) => (
                <li key={a.id} style={{ padding: "6px 0", borderTop: "1px solid var(--line, #eee)", fontSize: 13 }}>
                  {activityText(a)}{a.data?.reason && DECLINE_LABEL[a.data.reason] ? ` (${DECLINE_LABEL[a.data.reason]})` : ""}
                  <span className="faint" style={{ marginLeft: 6 }} title={fmtDate(a.at, true)}>{timeAgo(a.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
