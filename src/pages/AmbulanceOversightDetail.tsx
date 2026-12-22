import React from "react";
import { Link, useParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { Empty, PageHeader, SkeletonRows, Stat, useLoad } from "../ui/kit";
import { fmtDate, timeAgo } from "../ui/format";
import { flagClass, minutes } from "./BloodBankOversight";
import { KIND, TripRow, TripsTable, ambulanceFlagLabel } from "./AmbulanceOversight";
import type { Flag } from "./BloodBankOversight";

// One verified ambulance service for the admin team: standing, stations and their
// Rescue 1122 registration, vehicles and their check, team and drivers (no licence
// numbers), the last 30 days of requests and the activity feed. Opening it is audited.
type Vehicle = {
  id: string; branchName: string; plate: string; kind: string; equipment: string[]; status: string; dispatchBlock: string;
  registration: { number: string; expiryDate: string; daysLeft: number }; verification: { status: string; note: string };
};
type Detail = {
  organization: { id: string; applicationId: string; name: string; legalName: string; registrationNumber: string; province: string; status: string; verifiedAt: string | null; suspension: { reason: string; code: string; at: string | null } | null };
  flags: Flag[];
  stations: { id: string; name: string; city: string; phone: string; isMain: boolean; status: string; licence: { number: string; expiryDate: string; daysLeft: number }; listed: boolean; vehicles: number }[];
  vehicles: Vehicle[];
  team: { name: string; role: string; since: string; driver: { licenceExpiry: string; onDuty: boolean; block: string } | null }[];
  fleet: { vehicles: number; ready: number; unchecked: number; drivers: number; driversOnDuty: number };
  trips: { requests: number; completed: number; declined: number; expired: number; cancelled: number; open: number; medianAnswerMinutes: number | null };
  recentTrips: TripRow[];
  requests: { id: string; type: string; status: string; open: boolean; createdAt: string }[];
  activity: { id: string; type: string; actorName: string; actorType: string; at: string; data: Record<string, any> }[];
};

const ROLE: Record<string, string> = { owner: "Owner", manager: "Manager", dispatcher: "Dispatcher", driver: "Driver" };
const VEHICLE_STATUS: Record<string, string> = { available: "Available", on_trip: "On a trip", off_duty: "Off duty", maintenance: "In maintenance" };
const BLOCK: Record<string, string> = { NOT_CHECKED: "Waiting for our check", REGISTRATION_REJECTED: "Not confirmed", REGISTRATION_EXPIRED: "Registration expired", ON_TRIP: "On a trip", NOT_AVAILABLE: "Not available" };
const DRIVER_BLOCK: Record<string, string> = { NO_LICENCE: "No licence recorded", LICENCE_EXPIRED: "Licence expired", OFF_DUTY: "Off duty", ON_TRIP: "On a trip" };
const REQ: Record<string, string> = { licence_renewal: "Registration renewal", ownership_transfer: "Ownership transfer", new_branch: "New station" };
const activityText = (a: Detail["activity"][number]) => {
  const d = a.data || {};
  const who = a.actorName || (a.actorType === "admin" ? "Our team" : "");
  const what = d.plate ? ` · ${d.plate}` : d.name ? ` · ${d.name}` : "";
  return `${who ? `${who}: ` : ""}${a.type.replace(/_/g, " ")}${what}`;
};

export default function AmbulanceOversightDetail() {
  const { id = "" } = useParams();
  const load = useLoad<Detail>(() => adminApi.ambulanceOversightDetail(id).then((r) => r.data), [id]);
  const d = load.data;
  if (load.loading && !d) return <div className="card"><SkeletonRows rows={6} cols={4} /></div>;
  if (load.error || !d) return <Empty icon="alert" title="Couldn't load this ambulance service" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />;
  const o = d.organization;
  const missed = d.trips.expired + d.trips.declined;

  return (
    <div>
      <div className="faint" style={{ marginBottom: 6 }}><Link to="/ambulance-services">Verified ambulance services</Link> / {o.name}</div>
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
          {d.flags.map((f) => <span key={f.code} className={`badge ${flagClass(f)}`} style={{ marginRight: 6, marginBottom: 6, display: "inline-block" }}>{ambulanceFlagLabel(f)}</span>)}
        </div>
      )}

      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", marginBottom: 16 }}>
        <Stat label="Requests, 30 days" value={d.trips.requests} hint={`${d.trips.completed} completed`} />
        <Stat label="Missed, 30 days" value={missed} tone={missed ? "warn" : undefined} hint="Declined or no answer" />
        <Stat label="Median time to answer" value={minutes(d.trips.medianAnswerMinutes)} tone={d.trips.medianAnswerMinutes != null && d.trips.medianAnswerMinutes > 5 ? "hot" : undefined} />
        <Stat label="Vehicles ready / drivers on duty" value={`${d.fleet.ready}/${d.fleet.vehicles} · ${d.fleet.driversOnDuty}/${d.fleet.drivers}`} />
      </div>

      <h3 style={{ margin: "18px 0 8px" }}>Stations</h3>
      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead><tr><th>Station</th><th>Rescue 1122 registration</th><th>Listed</th><th>Vehicles</th></tr></thead>
          <tbody>
            {d.stations.map((s) => (
              <tr key={s.id}>
                <td><strong>{s.name}</strong>{s.isMain && <span className="badge badge-muted" style={{ marginLeft: 6 }}>Main</span>}<div className="faint" style={{ fontSize: 12 }}>{s.city} · {s.phone}{s.status !== "active" ? ` · ${s.status}` : ""}</div></td>
                <td>{s.licence.number}<div className="faint" style={{ fontSize: 12, color: s.licence.daysLeft <= 30 ? "var(--crimson)" : undefined }}>{s.licence.daysLeft < 0 ? "expired" : "valid until"} {s.licence.expiryDate}</div></td>
                <td>{s.listed ? <span className="badge badge-success">Listed</span> : <span className="badge badge-muted">Hidden</span>}</td>
                <td className="num">{s.vehicles}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 style={{ margin: "18px 0 8px" }}>Vehicles</h3>
      <div className="card" style={{ padding: 0 }}>
        {d.vehicles.length === 0 ? <Empty icon="inbox" title="No vehicles yet" /> : (
          <table className="table">
            <thead><tr><th>Vehicle</th><th>Station</th><th>Registration</th><th>Our check</th><th>Now</th></tr></thead>
            <tbody>
              {d.vehicles.map((v) => (
                <tr key={v.id}>
                  <td><strong>{v.plate}</strong><div className="faint" style={{ fontSize: 12 }}>{KIND[v.kind] || v.kind}</div></td>
                  <td>{v.branchName}</td>
                  <td>{v.registration.number}<div className="faint" style={{ fontSize: 12, color: v.registration.daysLeft <= 30 ? "var(--crimson)" : undefined }}>until {v.registration.expiryDate}</div></td>
                  <td>
                    <span className={`badge ${v.verification.status === "verified" ? "badge-success" : v.verification.status === "rejected" ? "badge-coral" : "badge-amber"}`}>
                      {v.verification.status === "verified" ? "Confirmed" : v.verification.status === "rejected" ? "Not confirmed" : "Waiting"}
                    </span>
                  </td>
                  <td>{VEHICLE_STATUS[v.status] || v.status}{v.dispatchBlock && v.dispatchBlock !== "ON_TRIP" ? <div className="faint" style={{ fontSize: 12 }}>{BLOCK[v.dispatchBlock] || v.dispatchBlock}</div> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div style={{ marginTop: 8 }}><Link to="/ambulance-services?tab=vehicles">Open vehicle checks</Link></div>

      <h3 style={{ margin: "18px 0 8px" }}>Team</h3>
      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead><tr><th>Name</th><th>Role</th><th>Driver</th><th>Since</th></tr></thead>
          <tbody>
            {d.team.map((m, i) => (
              <tr key={i}>
                <td>{m.name || <span className="faint">Not given</span>}</td>
                <td>{ROLE[m.role] || m.role}</td>
                <td>{m.driver ? <>{m.driver.onDuty ? "On duty" : "Off duty"}{m.driver.licenceExpiry ? ` · licence until ${m.driver.licenceExpiry}` : ""}{m.driver.block && m.driver.block !== "OFF_DUTY" ? <div className="faint" style={{ fontSize: 12 }}>{DRIVER_BLOCK[m.driver.block] || m.driver.block}</div> : null}</> : <span className="faint">—</span>}</td>
                <td>{fmtDate(m.since)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 style={{ margin: "18px 0 8px" }}>Latest requests</h3>
      <div className="card" style={{ padding: 0 }}>
        {d.recentTrips.length === 0 ? <Empty icon="inbox" title="No requests yet" /> : <TripsTable items={d.recentTrips} />}
      </div>

      {d.requests.length > 0 && (
        <>
          <h3 style={{ margin: "18px 0 8px" }}>Requests to our team</h3>
          <div className="card" style={{ padding: 0 }}>
            <table className="table">
              <tbody>
                {d.requests.map((r) => (
                  <tr key={r.id}><td><Link to={`/organization-requests/${r.id}`}>{REQ[r.type] || r.type}</Link></td><td>{r.status.replace(/_/g, " ")}</td><td>{fmtDate(r.createdAt)}</td></tr>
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
