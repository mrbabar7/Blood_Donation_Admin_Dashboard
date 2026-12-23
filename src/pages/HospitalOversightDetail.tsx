import React from "react";
import { Link, useParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { Empty, PageHeader, SkeletonRows, Stat, useLoad } from "../ui/kit";
import { fmtDate, timeAgo } from "../ui/format";
import { flagClass, minutes } from "./BloodBankOversight";
import type { Flag } from "./BloodBankOversight";
import { CareRow, CareStats, CareTable, MODE, hospitalFlagLabel } from "./HospitalOversight";

// One verified hospital for the admin team: standing, branches with their PHC licence,
// departments and services, bed counts and how fresh they are, team, the last 30 days of
// patient requests (no patient details) and the activity feed. Opening it is audited.
type Service = { id: string; name: string; mode: string; accepting: boolean; availability: string; needsReferral: boolean; feeMin: number | null; feeMax: number | null };
type Department = { id: string; name: string; phone: string; hours: string; services: Service[] };
type Beds = { beds: { kind: string; label: string; total: number; free: number }[]; reportedAt: string | null; stale: boolean; updatedByName: string };
type Detail = {
  organization: { id: string; applicationId: string; name: string; legalName: string; registrationNumber: string; province: string; status: string; verifiedAt: string | null; suspension: { reason: string; code: string; at: string | null } | null };
  flags: Flag[];
  branches: { id: string; name: string; city: string; phone: string; isMain: boolean; status: string; licence: { number: string; expiryDate: string; daysLeft: number }; listed: boolean; departments: Department[]; beds: Beds }[];
  team: { name: string; role: string; since: string }[];
  care: { departments: number; services: number; accepting: number; bedsFree: number; bedsTotal: number; bedsNotReported: number; bedsStale: number };
  requests30d: CareStats;
  recentRequests: CareRow[];
  organizationRequests: { id: string; type: string; status: string; open: boolean; createdAt: string }[];
  activity: { id: string; type: string; actorName: string; actorType: string; at: string; data: Record<string, any> }[];
};

const ROLE: Record<string, string> = { owner: "Owner", manager: "Manager", coordinator: "Coordinator", reception: "Reception" };
const AVAIL: Record<string, { label: string; cls: string }> = {
  available: { label: "Available", cls: "badge-success" },
  limited: { label: "Limited", cls: "badge-amber" },
  unavailable: { label: "Not available", cls: "badge-muted" },
};
const REQ: Record<string, string> = { licence_renewal: "Licence renewal", ownership_transfer: "Ownership transfer", new_branch: "New branch" };
const fee = (s: Service) =>
  s.feeMin == null && s.feeMax == null ? "" : s.feeMin != null && s.feeMax != null ? (s.feeMin === s.feeMax ? `Rs ${s.feeMin}` : `Rs ${s.feeMin}–${s.feeMax}`) : s.feeMin != null ? `from Rs ${s.feeMin}` : `up to Rs ${s.feeMax}`;
const activityText = (a: Detail["activity"][number]) => {
  const d = a.data || {};
  const who = a.actorName || (a.actorType === "admin" ? "Our team" : "");
  const what = d.service ? ` · ${d.service}` : d.name ? ` · ${d.name}` : typeof d.free === "number" ? ` · ${d.free} free` : "";
  return `${who ? `${who}: ` : ""}${a.type.replace(/_/g, " ")}${what}`;
};

export default function HospitalOversightDetail() {
  const { id = "" } = useParams();
  const load = useLoad<Detail>(() => adminApi.hospitalOversightDetail(id).then((r) => r.data), [id]);
  const d = load.data;
  if (load.loading && !d) return <div className="card"><SkeletonRows rows={6} cols={4} /></div>;
  if (load.error || !d) return <Empty icon="alert" title="Couldn't load this hospital" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />;
  const o = d.organization;
  const r = d.requests30d;
  const missed = r.unanswered;

  return (
    <div>
      <div className="faint" style={{ marginBottom: 6 }}><Link to="/hospital-services">Verified hospitals</Link> / {o.name}</div>
      <PageHeader
        title={o.name}
        subtitle={`${o.legalName} · ${o.province}${o.registrationNumber ? ` · Reg. ${o.registrationNumber}` : ""}${o.verifiedAt ? ` · Verified ${fmtDate(o.verifiedAt)}` : ""}`}
        actions={<Link className="btn btn-outline" to={`/organization-applications/${o.applicationId}`}>Application, suspend or reinstate</Link>}
      />
      {o.status === "suspended" && o.suspension && (
        <div className="card" style={{ borderColor: "var(--crimson)", marginBottom: 16 }}>
          <strong style={{ color: "var(--crimson)" }}>Suspended</strong> {o.suspension.at ? `since ${fmtDate(o.suspension.at)}` : ""}
          <div className="muted" style={{ marginTop: 4 }}>{o.suspension.reason}</div>
        </div>
      )}
      {d.flags.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          {d.flags.map((f) => <span key={f.code} className={`badge ${flagClass(f)}`} style={{ marginRight: 6, marginBottom: 6, display: "inline-block" }}>{hospitalFlagLabel(f)}</span>)}
        </div>
      )}

      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", marginBottom: 16 }}>
        <Stat label="Patient requests, 30 days" value={r.requests} hint={`${r.accepted} accepted · ${r.waiting} waiting`} />
        <Stat label="Unanswered, 30 days" value={missed} tone={missed ? "warn" : undefined} hint={`${r.declined} declined`} />
        <Stat label="Median time to answer" value={minutes(r.medianAnswerMinutes)} tone={r.medianAnswerMinutes != null && r.medianAnswerMinutes > 240 ? "hot" : undefined} />
        <Stat label="Beds free / services taking requests" value={`${d.care.bedsFree}/${d.care.bedsTotal} · ${d.care.accepting}/${d.care.services}`} />
      </div>

      <h3 style={{ margin: "18px 0 8px" }}>Branches</h3>
      {d.branches.map((b) => (
        <div key={b.id} className="card" style={{ marginBottom: 12 }}>
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <div>
              <strong>{b.name}</strong>{b.isMain && <span className="badge badge-muted" style={{ marginLeft: 6 }}>Main</span>}
              <div className="faint" style={{ fontSize: 12 }}>{b.city} · {b.phone}{b.status !== "active" ? ` · ${b.status.replace(/_/g, " ")}` : ""}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div>PHC licence {b.licence.number}</div>
              <div className="faint" style={{ fontSize: 12, color: b.licence.daysLeft <= 30 ? "var(--crimson)" : undefined }}>{b.licence.daysLeft < 0 ? "expired" : "valid until"} {b.licence.expiryDate}</div>
              {b.listed ? <span className="badge badge-success">Listed</span> : <span className="badge badge-muted">Hidden</span>}
            </div>
          </div>
          <div style={{ marginTop: 10 }}>
            <strong style={{ fontSize: 13 }}>Beds</strong>{" "}
            {b.beds.reportedAt ? (
              <span className={b.beds.stale ? "badge badge-amber" : "faint"} style={{ fontSize: 12 }}>updated {timeAgo(b.beds.reportedAt)}{b.beds.updatedByName ? ` by ${b.beds.updatedByName}` : ""}</span>
            ) : <span className="badge badge-amber">Not reported</span>}
            {b.beds.beds.length > 0 && (
              <div className="row" style={{ gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                {b.beds.beds.map((x) => <span key={x.kind} className="badge badge-muted">{x.label}: {x.free}/{x.total} free</span>)}
              </div>
            )}
          </div>
          {b.departments.length === 0 ? <div className="faint" style={{ marginTop: 10 }}>No departments yet.</div> : (
            <table className="table" style={{ marginTop: 10 }}>
              <thead><tr><th>Department</th><th>Service</th><th>Patients ask for</th><th>In the app</th><th>Fee</th></tr></thead>
              <tbody>
                {b.departments.flatMap((dep) =>
                  dep.services.length === 0
                    ? [<tr key={dep.id}><td>{dep.name}</td><td colSpan={4} className="faint">No services</td></tr>]
                    : dep.services.map((s, i) => (
                      <tr key={s.id}>
                        <td>{i === 0 ? dep.name : ""}</td>
                        <td>{s.name}{s.needsReferral ? <div className="faint" style={{ fontSize: 12 }}>Needs a referral</div> : null}</td>
                        <td>{MODE[s.mode] || s.mode}</td>
                        <td>{s.accepting ? <span className={`badge ${(AVAIL[s.availability] || AVAIL.available).cls}`}>{(AVAIL[s.availability] || AVAIL.available).label}</span> : <span className="badge badge-muted">Phone only</span>}</td>
                        <td>{fee(s) || <span className="faint">—</span>}</td>
                      </tr>
                    )),
                )}
              </tbody>
            </table>
          )}
        </div>
      ))}

      <h3 style={{ margin: "18px 0 8px" }}>Team</h3>
      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead><tr><th>Name</th><th>Role</th><th>Since</th></tr></thead>
          <tbody>
            {d.team.map((m, i) => (
              <tr key={i}>
                <td>{m.name || <span className="faint">Not given</span>}</td>
                <td>{ROLE[m.role] || m.role}</td>
                <td>{fmtDate(m.since)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 style={{ margin: "18px 0 8px" }}>Latest patient requests</h3>
      <div className="card" style={{ padding: 0 }}>
        {d.recentRequests.length === 0 ? <Empty icon="inbox" title="No patient requests yet" /> : <CareTable items={d.recentRequests} showHospital={false} />}
      </div>

      {d.organizationRequests.length > 0 && (
        <>
          <h3 style={{ margin: "18px 0 8px" }}>Requests to our team</h3>
          <div className="card" style={{ padding: 0 }}>
            <table className="table">
              <tbody>
                {d.organizationRequests.map((x) => (
                  <tr key={x.id}><td><Link to={`/organization-requests/${x.id}`}>{REQ[x.type] || x.type}</Link></td><td>{x.status.replace(/_/g, " ")}</td><td>{fmtDate(x.createdAt)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <h3 style={{ margin: "18px 0 8px" }}>Activity</h3>
      <div className="card">
        {d.activity.length === 0 ? <span className="faint">Nothing yet.</span> : d.activity.map((a) => (
          <div key={a.id} className="row" style={{ justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
            <span>{activityText(a)}</span>
            <span className="faint" title={fmtDate(a.at, true)}>{timeAgo(a.at)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
