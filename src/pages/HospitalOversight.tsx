import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import { Empty, PageHeader, Pager, SearchInput, SkeletonRows, Stat, Tabs, useDebounced, useLoad } from "../ui/kit";
import { fmtDate, timeAgo } from "../ui/format";
import { Flag, flagClass, minutes } from "./BloodBankOversight";

// Oversight of verified hospitals: what needs attention across them (licences, missing
// departments or services, out of date bed counts, unanswered patient requests) and
// patient requests across hospitals. Patients' names, phones and notes are never shown.
export type CareStats = { requests: number; accepted: number; completed: number; declined: number; unanswered: number; cancelled: number; open: number; waiting: number; medianAnswerMinutes: number | null };
type Row = {
  id: string; applicationId: string; name: string; legalName: string; province: string; status: string; verifiedAt: string | null;
  branches: number; listed: number; team: number; licenceDaysLeft: number | null; departments: number; services: number; accepting: number;
  bedsFree: number; bedsTotal: number; requests: CareStats; flags: Flag[];
};
type ListData = { items: Row[]; total: number; page: number; limit: number; totals: { organizations: number; suspended: number; needsAttention: number; waitingRequests: number; bedsFree: number } };
export type CareRow = {
  id: string; organizationId: string; hospitalName: string; branch: string; departmentName: string; serviceName: string; mode: string; status: string;
  declineReason: string; cancelledBy: string; createdAt: string; respondedAt: string | null; endedAt: string | null; answerMinutes: number | null;
};

export function hospitalFlagLabel(f: Flag): string {
  const d = f.data || {};
  const n = (x: number | string, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
  switch (f.code) {
    case "SUSPENDED": return d.reason === "licence_expired" ? "Suspended: licence expired" : d.reason === "owner_left" ? "Suspended: owner left" : "Suspended";
    case "LICENCE_EXPIRED": return "A branch's PHC licence has expired";
    case "LICENCE_EXPIRING": return `PHC licence expires in ${n(d.days, "day", "days")}`;
    case "MISSED_REQUESTS": return `${d.missed} of ${d.requests} patient requests unanswered in 30 days`;
    case "SLOW_ANSWERS": return `Median answer ${d.minutes} min`;
    case "NO_DEPARTMENTS": return `${n(d.count, "branch", "branches")} with no departments`;
    case "NO_SERVICES": return "No services listed";
    case "BEDS_OUT_OF_DATE": return `Bed counts out of date at ${n(d.count, "branch", "branches")}`;
    case "BRANCH_HIDDEN": return `${n(d.hidden, "branch", "branches")} hidden from search`;
    default: return f.code;
  }
}
export const CARE_STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "Waiting", cls: "badge-amber" },
  accepted: { label: "Accepted", cls: "badge-teal" },
  answered: { label: "Answered", cls: "badge-success" },
  completed: { label: "Done", cls: "badge-success" },
  no_show: { label: "Didn't come", cls: "badge-muted" },
  declined: { label: "Declined", cls: "badge-muted" },
  cancelled: { label: "Cancelled", cls: "badge-muted" },
  expired: { label: "Closed", cls: "badge-coral" },
};
export const MODE: Record<string, string> = { appointment: "Appointment", bed: "Bed", enquiry: "Question", emergency: "Emergency (call only)" };
export const CARE_DECLINE: Record<string, string> = {
  fully_booked: "Fully booked", not_available: "Not available", needs_referral: "Needs a referral", outside_scope: "Not offered",
  not_reachable: "Couldn't reach the patient", duplicate: "Duplicate", other: "Other",
};
const FLAGS = ["SUSPENDED", "LICENCE_EXPIRED", "LICENCE_EXPIRING", "MISSED_REQUESTS", "SLOW_ANSWERS", "NO_DEPARTMENTS", "NO_SERVICES", "BEDS_OUT_OF_DATE", "BRANCH_HIDDEN"];

type Tab = "hospitals" | "requests";

export default function HospitalOversight() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "hospitals";
  return (
    <div>
      <PageHeader title="Verified hospitals" subtitle="Standing, PHC licences, departments and services, how fresh bed counts are, and how patient requests are answered." />
      <Tabs value={tab} onChange={(t) => setParams({ tab: t })} items={[
        { key: "hospitals", label: "Hospitals" },
        { key: "requests", label: "Patient requests" },
      ]} />
      <div style={{ marginTop: 14 }}>
        {tab === "hospitals" && <HospitalsTab />}
        {tab === "requests" && <RequestsTab />}
      </div>
    </div>
  );
}

function HospitalsTab() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [flag, setFlag] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 300);
  const load = useLoad<ListData>(() => adminApi.hospitalOversight({ status, q: dq || undefined, flag: flag || undefined, page }).then((r) => r.data), [status, dq, flag, page]);
  useLiveRefresh("verification", load.reload);
  const totals = load.data?.totals;
  const items = load.data?.items || [];
  const totalPages = load.data ? Math.max(1, Math.ceil(load.data.total / load.data.limit)) : 1;
  return (
    <>
      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", marginBottom: 16 }}>
        <Stat label="Hospitals" value={totals ? totals.organizations : "—"} hint={totals && totals.suspended ? `${totals.suspended} suspended` : undefined} />
        <Stat label="Need attention" value={totals ? totals.needsAttention : "—"} tone={totals && totals.needsAttention ? "warn" : undefined} />
        <Stat label="Patient requests waiting" value={totals ? totals.waitingRequests : "—"} tone={totals && totals.waitingRequests ? "warn" : undefined} />
        <Stat label="Beds reported free" value={totals ? totals.bedsFree : "—"} />
      </div>
      <div className="row" style={{ gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by name or registration number" />
        <select className="select" style={{ width: 160 }} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status">
          <option value="all">All</option>
          <option value="verified">Verified</option>
          <option value="suspended">Suspended</option>
        </select>
        <select className="select" style={{ width: 260 }} value={flag} onChange={(e) => { setFlag(e.target.value); setPage(1); }} aria-label="Issue">
          <option value="">Any issue</option>
          {FLAGS.map((f) => <option key={f} value={f}>{hospitalFlagLabel({ code: f, severity: "info", data: { days: "N", count: "N", hidden: "N", missed: "N", requests: "N", minutes: "N" } }).replace(/N /g, "")}</option>)}
        </select>
      </div>
      <div className="card" style={{ padding: 0 }}>
        {load.loading && !load.data ? <div style={{ padding: 16 }}><SkeletonRows rows={5} cols={6} /></div>
          : load.error ? <Empty icon="alert" title="Couldn't load hospitals" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />
          : items.length === 0 ? <Empty icon="inbox" title="Nothing here" hint={flag || dq ? "No hospital matches these filters." : "Hospitals appear here once they are verified."} />
          : (
            <table className="table">
              <thead><tr><th>Hospital</th><th>Needs attention</th><th>Branches</th><th>Services taking requests</th><th>Beds free</th><th>Patient requests, 30 days</th></tr></thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id} className="clickable" onClick={() => navigate(`/hospital-services/${r.id}`)}>
                    <td>
                      <strong>{r.name}</strong>
                      <div className="faint" style={{ fontSize: 12 }}>{r.province}</div>
                    </td>
                    <td>
                      {r.flags.length === 0 ? <span className="badge badge-success">All good</span>
                        : r.flags.map((f) => <span key={f.code} className={`badge ${flagClass(f)}`} style={{ marginRight: 4, marginBottom: 4, display: "inline-block" }}>{hospitalFlagLabel(f)}</span>)}
                    </td>
                    <td className="num">{r.listed}/{r.branches} listed</td>
                    <td className="num">{r.accepting}/{r.services}<div className="faint" style={{ fontSize: 12 }}>{r.departments} departments</div></td>
                    <td className="num">{r.bedsFree}/{r.bedsTotal}</td>
                    <td className="num">
                      {r.requests.requests}
                      <div className="faint" style={{ fontSize: 12 }}>{r.requests.waiting} waiting · {r.requests.unanswered} unanswered · {minutes(r.requests.medianAnswerMinutes)}</div>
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

export function CareTable({ items, onOpen, showHospital = true }: { items: CareRow[]; onOpen?: (r: CareRow) => void; showHospital?: boolean }) {
  return (
    <table className="table">
      <thead><tr>{showHospital && <th>Hospital</th>}<th>Service</th><th>Asked for</th><th>Status</th><th>Answered in</th><th>Asked</th></tr></thead>
      <tbody>
        {items.map((r) => {
          const st = CARE_STATUS[r.status] || { label: r.status, cls: "badge-muted" };
          return (
            <tr key={r.id} className={onOpen ? "clickable" : undefined} onClick={onOpen ? () => onOpen(r) : undefined}>
              {showHospital && <td>{r.hospitalName}{r.branch ? <div className="faint" style={{ fontSize: 12 }}>{r.branch}</div> : null}</td>}
              <td>{r.serviceName}<div className="faint" style={{ fontSize: 12 }}>{r.departmentName}</div></td>
              <td>{MODE[r.mode] || r.mode}</td>
              <td>
                <span className={`badge ${st.cls}`}>{st.label}</span>
                {r.declineReason && <div className="faint" style={{ fontSize: 12 }}>{CARE_DECLINE[r.declineReason] || r.declineReason}</div>}
                {r.status === "cancelled" && r.cancelledBy && <div className="faint" style={{ fontSize: 12 }}>by {r.cancelledBy === "system" ? "the platform" : r.cancelledBy === "staff" ? "the hospital" : "the patient"}</div>}
              </td>
              <td className="num">{minutes(r.answerMinutes)}</td>
              <td title={fmtDate(r.createdAt, true)}>{timeAgo(r.createdAt)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function RequestsTab() {
  const navigate = useNavigate();
  const [status, setStatus] = useState("");
  const [pages, setPages] = useState<CareRow[][]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const load = useLoad<{ items: CareRow[]; hasMore: boolean }>(() => adminApi.hospitalRequests({ status: status || undefined }).then((r) => {
    setPages([]);
    setHasMore(r.data.hasMore);
    return r.data;
  }), [status]);
  const items = [...(load.data?.items || []), ...pages.flat()];
  const more = async () => {
    setLoadingMore(true);
    setMoreError("");
    try {
      const r = await adminApi.hospitalRequests({ status: status || undefined, before: items[items.length - 1]?.id });
      setPages((p) => [...p, r.data.items]);
      setHasMore(r.data.hasMore);
    } catch {
      setMoreError("Couldn't load more. Try again.");
    } finally {
      setLoadingMore(false);
    }
  };
  return (
    <>
      <div className="row" style={{ gap: 8, marginBottom: 12 }}>
        <select className="select" style={{ width: 200 }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Request status">
          <option value="">All statuses</option>
          <option value="open">Open</option>
          {Object.entries(CARE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <span className="faint" style={{ fontSize: 12.5 }}>Patients' names, phone numbers and notes stay with the hospital's staff.</span>
      </div>
      <div className="card" style={{ padding: 0 }}>
        {load.loading && !load.data ? <div style={{ padding: 16 }}><SkeletonRows rows={6} cols={6} /></div>
          : load.error ? <Empty icon="alert" title="Couldn't load patient requests" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />
          : items.length === 0 ? <Empty icon="inbox" title="No patient requests" hint="Requests patients send to verified hospitals appear here." />
          : <CareTable items={items} onOpen={(r) => navigate(`/hospital-services/${r.organizationId}`)} />}
      </div>
      {moreError && <div className="faint" style={{ marginTop: 8, color: "var(--crimson)" }}>{moreError}</div>}
      {hasMore && <button className="btn btn-outline" style={{ marginTop: 12 }} disabled={loadingMore} onClick={more}>{loadingMore ? "Loading…" : "Show more"}</button>}
    </>
  );
}
