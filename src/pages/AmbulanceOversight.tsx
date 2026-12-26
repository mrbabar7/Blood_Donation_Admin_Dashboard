import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useLiveRefresh } from "../context/useLiveRefresh";
import { Empty, PageHeader, Pager, SearchInput, SkeletonRows, Stat, Tabs, useDebounced, useLoad } from "../ui/kit";
import { useToast } from "../ui/overlays";
import { errMsg, fmtDate, timeAgo } from "../ui/format";
import { Flag, flagClass, minutes } from "./BloodBankOversight";

// Oversight of verified ambulance services: what needs attention across them, the
// platform check of each ambulance's Rescue 1122 registration, and emergency requests
// across services. Requesters' phones and pickup addresses are never shown here.
type Trips = { requests: number; completed: number; declined: number; expired: number; cancelled: number; open: number; waiting: number; medianAnswerMinutes: number | null };
type Row = {
  id: string; applicationId: string; name: string; legalName: string; province: string; status: string; verifiedAt: string | null;
  stations: number; listed: number; team: number; licenceDaysLeft: number | null; vehicles: number; ready: number; unchecked: number; drivers: number; driversOnDuty: number;
  trips: Trips; flags: Flag[];
};
type ListData = { items: Row[]; total: number; page: number; limit: number; totals: { organizations: number; suspended: number; needsAttention: number; vehiclesToCheck: number; openTrips: number } };
type VehicleRow = {
  id: string; plate: string; kind: string; branchName: string; city: string; equipment: string[];
  registration: { number: string; expiryDate: string; daysLeft: number }; verification: { status: string; note: string }; revision: number;
  organization: { id: string; name: string; status: string }; addedAt: string;
};
export type TripRow = {
  id: string; organizationId: string; serviceName: string; station: string; status: string; condition: string; need: string; vehicle: string;
  createdAt: string; answeredAt: string | null; endedAt: string | null; answerMinutes: number | null; declineReason: string; cancelledBy: string;
};

export function ambulanceFlagLabel(f: Flag): string {
  const d = f.data || {};
  const n = (x: number | string, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
  switch (f.code) {
    case "SUSPENDED": return d.reason === "licence_expired" ? "Suspended: registration expired" : d.reason === "owner_left" ? "Suspended: owner left" : "Suspended";
    case "LICENCE_EXPIRED": return "A station's Rescue 1122 registration has expired";
    case "LICENCE_EXPIRING": return `Registration expires in ${n(d.days, "day", "days")}`;
    case "MISSED_REQUESTS": return `${d.missed} of ${d.requests} requests missed in 30 days`;
    case "SLOW_ANSWERS": return `Median answer ${d.minutes} min`;
    case "VEHICLE_REGISTRATION_EXPIRED": return `${n(d.count, "vehicle", "vehicles")} with expired registration`;
    case "VEHICLES_UNCHECKED": return `${n(d.count, "vehicle", "vehicles")} waiting for our check`;
    case "NO_VEHICLE_READY": return "No vehicle ready";
    case "DRIVER_LICENCE_EXPIRED": return `${n(d.count, "driver licence", "driver licences")} expired`;
    case "BRANCH_HIDDEN": return `${n(d.hidden, "station", "stations")} hidden from search`;
    default: return f.code;
  }
}
export const TRIP_STATUS: Record<string, { label: string; cls: string }> = {
  requested: { label: "Waiting", cls: "badge-amber" },
  assigned: { label: "Ambulance sent", cls: "badge-teal" },
  en_route: { label: "On the way", cls: "badge-teal" },
  at_pickup: { label: "At pickup", cls: "badge-teal" },
  transporting: { label: "Carrying patient", cls: "badge-teal" },
  completed: { label: "Completed", cls: "badge-success" },
  declined: { label: "Declined", cls: "badge-muted" },
  cancelled: { label: "Cancelled", cls: "badge-muted" },
  expired: { label: "No answer", cls: "badge-coral" },
};
export const CONDITION: Record<string, string> = {
  accident: "Accident", breathing: "Breathing problem", cardiac: "Chest pain or heart", stroke: "Stroke signs", pregnancy: "Pregnancy or labour",
  unconscious: "Unconscious", bleeding: "Heavy bleeding", transfer: "Hospital transfer", other: "Something else",
};
export const KIND: Record<string, string> = { bls: "Basic life support", als: "Advanced life support", patient_transport: "Patient transport" };
export const TRIP_DECLINE: Record<string, string> = { no_vehicle: "No vehicle free", out_of_area: "Outside their area", not_reachable: "Couldn't reach the requester", duplicate: "Duplicate", other: "Other" };
const METHOD: Record<string, string> = { pes_phone: "Phone call to Rescue 1122", pes_letter: "Letter from Rescue 1122", pes_office_visit: "Rescue 1122 office visit" };
const FLAGS = ["SUSPENDED", "LICENCE_EXPIRED", "LICENCE_EXPIRING", "MISSED_REQUESTS", "SLOW_ANSWERS", "VEHICLES_UNCHECKED", "VEHICLE_REGISTRATION_EXPIRED", "NO_VEHICLE_READY", "DRIVER_LICENCE_EXPIRED", "BRANCH_HIDDEN"];

type Tab = "services" | "vehicles" | "trips";

export default function AmbulanceOversight() {
  const [params, setParams] = useSearchParams();
  // Checking a vehicle is part of reviewing, not of monitoring.
  const review = useAdminAuth().hasPermission("approve_verification");
  const asked = (params.get("tab") as Tab) || "services";
  const tab = asked === "vehicles" && !review ? "services" : asked;
  return (
    <div>
      <PageHeader title="Verified ambulance services" subtitle="Standing, fleet readiness, how emergency requests are answered, and the Rescue 1122 check of each ambulance." />
      <Tabs value={tab} onChange={(t) => setParams({ tab: t })} items={[
        { key: "services", label: "Services" },
        ...(review ? [{ key: "vehicles" as const, label: "Vehicles to check" }] : []),
        { key: "trips", label: "Requests" },
      ]} />
      <div style={{ marginTop: 14 }}>
        {tab === "services" && <ServicesTab />}
        {tab === "vehicles" && <VehiclesTab />}
        {tab === "trips" && <TripsTab />}
      </div>
    </div>
  );
}

function ServicesTab() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [flag, setFlag] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 300);
  const load = useLoad<ListData>(() => adminApi.ambulanceOversight({ status, q: dq || undefined, flag: flag || undefined, page }).then((r) => r.data), [status, dq, flag, page]);
  useLiveRefresh("verification", load.reload);
  const totals = load.data?.totals;
  const items = load.data?.items || [];
  const totalPages = load.data ? Math.max(1, Math.ceil(load.data.total / load.data.limit)) : 1;
  return (
    <>
      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", marginBottom: 16 }}>
        <Stat label="Ambulance services" value={totals ? totals.organizations : "—"} hint={totals && totals.suspended ? `${totals.suspended} suspended` : undefined} />
        <Stat label="Need attention" value={totals ? totals.needsAttention : "—"} tone={totals && totals.needsAttention ? "warn" : undefined} />
        <Stat label="Vehicles to check" value={totals ? totals.vehiclesToCheck : "—"} tone={totals && totals.vehiclesToCheck ? "warn" : undefined} />
        <Stat label="Open requests and trips" value={totals ? totals.openTrips : "—"} />
      </div>
      <div className="row" style={{ gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by name or registration number" />
        <select className="select" style={{ width: 160 }} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="all">All</option>
          <option value="verified">Verified</option>
          <option value="suspended">Suspended</option>
        </select>
        <select className="select" style={{ width: 260 }} value={flag} onChange={(e) => { setFlag(e.target.value); setPage(1); }}>
          <option value="">Any issue</option>
          {FLAGS.map((f) => <option key={f} value={f}>{ambulanceFlagLabel({ code: f, severity: "info", data: { days: "N", count: "N", hidden: "N", missed: "N", requests: "N", minutes: "N" } }).replace(/N /g, "")}</option>)}
        </select>
      </div>
      <div className="card" style={{ padding: 0 }}>
        {load.loading && !load.data ? <div style={{ padding: 16 }}><SkeletonRows rows={5} cols={6} /></div>
          : load.error ? <Empty icon="alert" title="Couldn't load ambulance services" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />
          : items.length === 0 ? <Empty icon="inbox" title="Nothing here" hint={flag || dq ? "No ambulance service matches these filters." : "Ambulance services appear here once they are verified."} />
          : (
            <table className="table">
              <thead><tr><th>Service</th><th>Needs attention</th><th>Stations</th><th>Vehicles ready</th><th>Drivers on duty</th><th>Requests, 30 days</th></tr></thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id} className="clickable" onClick={() => navigate(`/ambulance-services/${r.id}`)}>
                    <td>
                      <strong>{r.name}</strong>
                      <div className="faint" style={{ fontSize: 12 }}>{r.province}</div>
                    </td>
                    <td>
                      {r.flags.length === 0 ? <span className="badge badge-success">All good</span>
                        : r.flags.map((f) => <span key={f.code} className={`badge ${flagClass(f)}`} style={{ marginRight: 4, marginBottom: 4, display: "inline-block" }}>{ambulanceFlagLabel(f)}</span>)}
                    </td>
                    <td className="num">{r.listed}/{r.stations} listed</td>
                    <td className="num">{r.ready}/{r.vehicles}{r.unchecked ? <div className="faint" style={{ fontSize: 12 }}>{r.unchecked} to check</div> : null}</td>
                    <td className="num">{r.driversOnDuty}/{r.drivers}</td>
                    <td className="num">
                      {r.trips.requests}
                      <div className="faint" style={{ fontSize: 12 }}>{r.trips.completed} completed · {r.trips.expired + r.trips.declined} missed · {minutes(r.trips.medianAnswerMinutes)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>
      <Pager page={page} totalPages={totalPages} total={load.data?.total} onPage={setPage} />
    </>
  );
}

function VehiclesTab() {
  const toast = useToast();
  const navigate = useNavigate();
  const [status, setStatus] = useState("unverified");
  const [method, setMethod] = useState<Record<string, string>>({});
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const load = useLoad<{ items: VehicleRow[]; methods: string[] }>(() => adminApi.ambulanceVehicles({ status }).then((r) => r.data), [status]);
  useLiveRefresh("verification", load.reload);
  const items = load.data?.items || [];
  const decide = async (v: VehicleRow, result: "verified" | "rejected") => {
    if (result === "verified" && !method[v.id]) return toast.error("Choose how the registration was confirmed with Rescue 1122.");
    if (result === "rejected" && note.trim().length < 5) return toast.error("Say why, so the service can fix it (at least 5 characters).");
    setBusy(v.id);
    try {
      await adminApi.verifyAmbulanceVehicle(v.id, { result, method: method[v.id], note: result === "rejected" ? note.trim() : "", revision: v.revision });
      toast.success(result === "verified" ? `${v.plate} confirmed. It can now take trips.` : `${v.plate} not confirmed. The service was told why.`);
      setRejecting(null);
      setNote("");
      load.reload();
    } catch (e) {
      toast.error(errMsg(e));
      load.reload();
    } finally {
      setBusy("");
    }
  };
  return (
    <>
      <div className="row" style={{ gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <select className="select" style={{ width: 200 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="unverified">Waiting for check</option>
          <option value="rejected">Not confirmed</option>
          <option value="verified">Confirmed</option>
        </select>
        <span className="faint" style={{ fontSize: 12.5 }}>Confirm each number with Rescue 1122 (Punjab Emergency Service) before marking it. Every decision is in the audit log.</span>
      </div>
      <div className="card" style={{ padding: 0 }}>
        {load.loading && !load.data ? <div style={{ padding: 16 }}><SkeletonRows rows={5} cols={6} /></div>
          : load.error ? <Empty icon="alert" title="Couldn't load vehicles" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />
          : items.length === 0 ? <Empty icon="inbox" title={status === "unverified" ? "No vehicle is waiting" : "Nothing here"} hint="Vehicles appear here when a verified ambulance service adds them." />
          : (
            <table className="table">
              <thead><tr><th>Vehicle</th><th>Service</th><th>Rescue 1122 registration</th><th>Added</th><th style={{ width: 320 }}>Decision</th></tr></thead>
              <tbody>
                {items.map((v) => (
                  <tr key={v.id}>
                    <td><strong>{v.plate}</strong><div className="faint" style={{ fontSize: 12 }}>{KIND[v.kind] || v.kind}</div></td>
                    <td>
                      <a className="link" onClick={() => navigate(`/ambulance-services/${v.organization.id}`)}>{v.organization.name}</a>
                      <div className="faint" style={{ fontSize: 12 }}>{v.branchName}{v.city ? `, ${v.city}` : ""}</div>
                    </td>
                    <td>
                      {v.registration.number}
                      <div className="faint" style={{ fontSize: 12, color: v.registration.daysLeft <= 30 ? "var(--crimson)" : undefined }}>valid until {v.registration.expiryDate}</div>
                      {v.verification.status === "rejected" && v.verification.note && <div className="faint" style={{ fontSize: 12 }}>Last note: {v.verification.note}</div>}
                    </td>
                    <td title={fmtDate(v.addedAt, true)}>{timeAgo(v.addedAt)}</td>
                    <td>
                      {rejecting === v.id ? (
                        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                          <input className="input" style={{ flex: 1, minWidth: 160 }} placeholder="Why it couldn't be confirmed" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
                          <button className="btn btn-danger" disabled={busy === v.id} onClick={() => decide(v, "rejected")}>Not confirmed</button>
                          <button className="btn btn-outline" onClick={() => { setRejecting(null); setNote(""); }}>Back</button>
                        </div>
                      ) : (
                        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                          <select className="select" style={{ width: 190 }} value={method[v.id] || ""} onChange={(e) => setMethod({ ...method, [v.id]: e.target.value })} aria-label="How it was confirmed">
                            <option value="">How was it confirmed?</option>
                            {(load.data?.methods || Object.keys(METHOD)).map((m) => <option key={m} value={m}>{METHOD[m] || m}</option>)}
                          </select>
                          {v.verification.status !== "verified" && <button className="btn btn-primary" disabled={busy === v.id} onClick={() => decide(v, "verified")}>Confirm</button>}
                          {v.verification.status !== "rejected" && <button className="btn btn-outline" disabled={busy === v.id} onClick={() => { setRejecting(v.id); setNote(""); }}>Reject</button>}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>
    </>
  );
}

export function TripsTable({ items, onOpen }: { items: TripRow[]; onOpen?: (r: TripRow) => void }) {
  return (
    <table className="table">
      <thead><tr><th>Service</th><th>What happened</th><th>Status</th><th>Vehicle</th><th>Answered in</th><th>Asked</th></tr></thead>
      <tbody>
        {items.map((r) => {
          const st = TRIP_STATUS[r.status] || { label: r.status, cls: "badge-muted" };
          return (
            <tr key={r.id} className={onOpen ? "clickable" : undefined} onClick={onOpen ? () => onOpen(r) : undefined}>
              <td>{r.serviceName}{r.station ? <div className="faint" style={{ fontSize: 12 }}>{r.station}</div> : null}</td>
              <td>{CONDITION[r.condition] || r.condition}{r.need !== "any" ? <div className="faint" style={{ fontSize: 12 }}>{KIND[r.need] || r.need}</div> : null}</td>
              <td>
                <span className={`badge ${st.cls}`}>{st.label}</span>
                {r.declineReason && <div className="faint" style={{ fontSize: 12 }}>{TRIP_DECLINE[r.declineReason] || r.declineReason}</div>}
                {r.status === "cancelled" && r.cancelledBy && <div className="faint" style={{ fontSize: 12 }}>by {r.cancelledBy === "system" ? "the platform" : r.cancelledBy === "staff" ? "the service" : "the requester"}</div>}
              </td>
              <td>{r.vehicle || <span className="faint">—</span>}</td>
              <td className="num">{minutes(r.answerMinutes)}</td>
              <td title={fmtDate(r.createdAt, true)}>{timeAgo(r.createdAt)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function TripsTab() {
  const navigate = useNavigate();
  const [status, setStatus] = useState("");
  const [pages, setPages] = useState<TripRow[][]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const load = useLoad<{ items: TripRow[]; hasMore: boolean }>(() => adminApi.ambulanceTrips({ status: status || undefined }).then((r) => {
    setPages([]);
    setHasMore(r.data.hasMore);
    return r.data;
  }), [status]);
  const items = [...(load.data?.items || []), ...pages.flat()];
  const more = async () => {
    setLoadingMore(true);
    try {
      const r = await adminApi.ambulanceTrips({ status: status || undefined, before: items[items.length - 1]?.id });
      setPages((p) => [...p, r.data.items]);
      setHasMore(r.data.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };
  return (
    <>
      <div className="row" style={{ gap: 8, marginBottom: 12 }}>
        <select className="select" style={{ width: 200 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option value="open">Open</option>
          {Object.entries(TRIP_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <span className="faint" style={{ fontSize: 12.5 }}>Phone numbers, names and addresses stay with the service's staff.</span>
      </div>
      <div className="card" style={{ padding: 0 }}>
        {load.loading && !load.data ? <div style={{ padding: 16 }}><SkeletonRows rows={6} cols={6} /></div>
          : load.error ? <Empty icon="alert" title="Couldn't load requests" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />
          : items.length === 0 ? <Empty icon="inbox" title="No requests" hint="Emergency requests to verified ambulance services appear here." />
          : <TripsTable items={items} onOpen={(r) => navigate(`/ambulance-services/${r.organizationId}`)} />}
      </div>
      {hasMore && <button className="btn btn-outline" style={{ marginTop: 12 }} disabled={loadingMore} onClick={more}>{loadingMore ? "Loading…" : "Show more"}</button>}
    </>
  );
}
