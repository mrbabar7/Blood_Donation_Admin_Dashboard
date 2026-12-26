import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import { Empty, PageHeader, Pager, SearchInput, SkeletonRows, Stat, Tabs, useDebounced, useLoad } from "../ui/kit";
import { useToast } from "../ui/overlays";
import { errMsg, fmtDate, timeAgo } from "../ui/format";

// Oversight of verified blood banks (F9): what needs attention across all of them, the
// reservations they receive, and a report for a period with a CSV export. Read-only;
// suspending and reinstating stay on the application page.
export type Flag = { code: string; severity: "critical" | "warning" | "info"; data: Record<string, any> };
type Row = {
  id: string; applicationId: string; name: string; legalName: string; province: string; status: string; standing?: string; verifiedAt: string | null; ownerName: string;
  branches: number; listed: number; team: number; licenceDaysLeft: number | null; oldestStockAt: number | null; pending: number; held: number; slow: number; unitsInStock: number; flags: Flag[];
};
type ListData = { items: Row[]; total: number; page: number; limit: number; totals: { organizations: number; suspended: number; needsAttention: number; pendingReservations: number; slowReservations: number } };
type ResRow = {
  id: string; organizationId: string; bankName: string; bloodGroup: string; units: number; requesterName: string; status: string; declineReason: string; closedReason: string;
  createdAt: string; respondedAt: string | null; answerMinutes: number | null;
};
type ReportRow = {
  id: string; name: string; province: string; status: string; branches: number; reservations: number; answered: number; fulfilled: number; declined: number; unanswered: number; cancelled: number;
  medianAnswerMinutes: number | null; unitsReceived: number; unitsIssued: number; unitsDiscarded: number; unitsExpired: number;
};
type Report = {
  period: { from: string; to: string };
  totals: { organizations: number; suspended: number; newlyVerified: number; reservations: number; fulfilled: number; fulfilmentRate: number | null; declined: number; expired: number; noShow: number; medianAnswerMinutes: number | null; unitsIssued: number; unitsDiscarded: number; unitsExpired: number; declineReasons: Record<string, number> };
  rows: ReportRow[];
};

export function flagLabel(f: Flag): string {
  const d = f.data || {};
  switch (f.code) {
    case "SUSPENDED": return d.reason === "licence_expired" ? "Suspended: licence expired" : d.reason === "owner_left" ? "Suspended: owner left" : "Suspended";
    case "LICENCE_EXPIRED": return "A branch licence has expired";
    case "LICENCE_EXPIRING": return `Licence expires in ${d.days} day${d.days === 1 ? "" : "s"}`;
    case "SLOW_ANSWERS": return `${d.count} reservation${d.count === 1 ? "" : "s"} unanswered for 2+ hours`;
    case "STOCK_NEVER_SET": return "Stock never set";
    case "STOCK_STALE": return `Stock not updated for ${d.days} days`;
    case "BRANCH_HIDDEN": return `${d.hidden} branch${d.hidden === 1 ? "" : "es"} hidden from search`;
    default: return f.code;
  }
}
export const flagClass = (f: Flag) => (f.severity === "critical" ? "badge-coral" : f.severity === "warning" ? "badge-amber" : "badge-muted");
export const RES_STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "Waiting", cls: "badge-amber" },
  confirmed: { label: "Held", cls: "badge-teal" },
  fulfilled: { label: "Handed over", cls: "badge-success" },
  declined: { label: "Declined", cls: "badge-muted" },
  cancelled: { label: "Cancelled", cls: "badge-muted" },
  no_show: { label: "Didn't come", cls: "badge-muted" },
  expired: { label: "Expired", cls: "badge-coral" },
};
export const DECLINE_LABEL: Record<string, string> = {
  no_stock: "Not in stock", not_reachable: "Couldn't reach the requester", needs_doctor_request: "Needs a doctor's request", outside_hours: "Outside hours", other: "Other", unspecified: "Not given",
};
const FLAGS = ["SUSPENDED", "LICENCE_EXPIRED", "LICENCE_EXPIRING", "SLOW_ANSWERS", "STOCK_NEVER_SET", "STOCK_STALE", "BRANCH_HIDDEN"];
export const minutes = (m: number | null | undefined) => (m == null ? "—" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);
const isoDay = (offset: number) => new Date(Date.now() + 5 * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);

type Tab = "attention" | "reservations" | "report";

export default function BloodBankOversight() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "attention";
  return (
    <div>
      <PageHeader title="Verified blood banks" subtitle="How verified blood banks are doing: licences, stock, reservations and what needs your attention." />
      <Tabs value={tab} onChange={(t) => setParams({ tab: t })} items={[
        { key: "attention", label: "Blood banks" },
        { key: "reservations", label: "Reservations" },
        { key: "report", label: "Report" },
      ]} />
      <div style={{ marginTop: 14 }}>
        {tab === "attention" && <BanksTab />}
        {tab === "reservations" && <ReservationsTab />}
        {tab === "report" && <ReportTab />}
      </div>
    </div>
  );
}

function BanksTab() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [flag, setFlag] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 300);
  const load = useLoad<ListData>(() => adminApi.orgOversight({ status, q: dq || undefined, flag: flag || undefined, page }).then((r) => r.data), [status, dq, flag, page]);
  useLiveRefresh("verification", load.reload);
  const totals = load.data?.totals;
  const items = load.data?.items || [];
  const totalPages = load.data ? Math.max(1, Math.ceil(load.data.total / load.data.limit)) : 1;
  return (
    <>
      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", marginBottom: 16 }}>
        <Stat label="Blood banks" value={totals ? totals.organizations : "—"} hint={totals && totals.suspended ? `${totals.suspended} suspended` : undefined} />
        <Stat label="Need attention" value={totals ? totals.needsAttention : "—"} tone={totals && totals.needsAttention ? "warn" : undefined} />
        <Stat label="Reservations waiting" value={totals ? totals.pendingReservations : "—"} />
        <Stat label="Waiting 2+ hours" value={totals ? totals.slowReservations : "—"} tone={totals && totals.slowReservations ? "hot" : undefined} />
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
          {FLAGS.map((f) => <option key={f} value={f}>{flagLabel({ code: f, severity: "info", data: { days: "N", count: "N", hidden: "N" } }).replace(/ N /, " … ").replace(/^N /, "")}</option>)}
        </select>
      </div>
      <div className="card" style={{ padding: 0 }}>
        {load.loading && !load.data ? <div style={{ padding: 16 }}><SkeletonRows rows={5} cols={6} /></div>
          : load.error ? <Empty icon="alert" title="Couldn't load blood banks" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />
          : items.length === 0 ? <Empty icon="inbox" title="Nothing here" hint={flag || dq ? "No blood bank matches these filters." : "Blood banks appear here once they are verified."} />
          : (
            <table className="table">
              <thead><tr><th>Blood bank</th><th>Needs attention</th><th>Branches</th><th>Team</th><th>Reservations</th><th>Units in stock</th></tr></thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id} className="clickable" onClick={() => navigate(`/blood-banks/${r.id}`)}>
                    <td>
                      <strong>{r.name}</strong>
                      <div className="faint" style={{ fontSize: 12 }}>{r.province}{r.ownerName ? ` · Owner ${r.ownerName}` : ""}</div>
                    </td>
                    <td>
                      {r.flags.length === 0 ? <span className="badge badge-success">All good</span>
                        : r.flags.map((f) => <span key={f.code} className={`badge ${flagClass(f)}`} style={{ marginRight: 4, marginBottom: 4, display: "inline-block" }}>{flagLabel(f)}</span>)}
                    </td>
                    <td className="num">{r.listed}/{r.branches} listed</td>
                    <td className="num">{r.team}</td>
                    <td className="num">{r.pending} waiting{r.held ? `, ${r.held} held` : ""}</td>
                    <td className="num">{r.unitsInStock || "—"}</td>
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

function ReservationsTab() {
  const navigate = useNavigate();
  const [status, setStatus] = useState("");
  const [pages, setPages] = useState<ResRow[][]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const load = useLoad<{ items: ResRow[]; hasMore: boolean }>(() => adminApi.orgOversightReservations({ status: status || undefined }).then((r) => {
    setPages([]);
    setHasMore(r.data.hasMore);
    return r.data;
  }), [status]);
  const items = [...(load.data?.items || []), ...pages.flat()];
  const more = async () => {
    setLoadingMore(true);
    try {
      const r = await adminApi.orgOversightReservations({ status: status || undefined, before: items[items.length - 1]?.id });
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
          {Object.entries(RES_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <span className="faint" style={{ fontSize: 12.5 }}>Phone numbers stay with the blood bank's staff.</span>
      </div>
      <div className="card" style={{ padding: 0 }}>
        {load.loading && !load.data ? <div style={{ padding: 16 }}><SkeletonRows rows={6} cols={6} /></div>
          : load.error ? <Empty icon="alert" title="Couldn't load reservations" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />
          : items.length === 0 ? <Empty icon="inbox" title="No reservations" hint="Reservations at verified blood banks appear here." />
          : (
            <table className="table">
              <thead><tr><th>Blood bank</th><th>Blood</th><th>Requester</th><th>Status</th><th>Answered in</th><th>Asked</th></tr></thead>
              <tbody>
                {items.map((r) => {
                  const st = RES_STATUS[r.status] || { label: r.status, cls: "badge-muted" };
                  return (
                    <tr key={r.id} className="clickable" onClick={() => navigate(`/blood-banks/${r.organizationId}`)}>
                      <td>{r.bankName}</td>
                      <td><strong>{r.bloodGroup}</strong> · {r.units} unit{r.units === 1 ? "" : "s"}</td>
                      <td>{r.requesterName || <span className="faint">Not given</span>}</td>
                      <td>
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                        {r.declineReason && <div className="faint" style={{ fontSize: 12 }}>{DECLINE_LABEL[r.declineReason] || r.declineReason}</div>}
                        {r.status === "expired" && <div className="faint" style={{ fontSize: 12 }}>{r.closedReason === "hold_ended" ? "Not collected in time" : "Never answered"}</div>}
                      </td>
                      <td className="num">{minutes(r.answerMinutes)}</td>
                      <td title={fmtDate(r.createdAt, true)}>{timeAgo(r.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
      </div>
      {hasMore && <button className="btn btn-outline" style={{ marginTop: 12 }} disabled={loadingMore} onClick={more}>{loadingMore ? "Loading…" : "Show more"}</button>}
    </>
  );
}

function ReportTab() {
  const toast = useToast();
  const [from, setFrom] = useState(isoDay(-29));
  const [to, setTo] = useState(isoDay(0));
  const [downloading, setDownloading] = useState(false);
  const load = useLoad<{ report: Report }>(() => adminApi.orgOversightReport({ from, to }).then((r) => r.data), [from, to]);
  const r = load.data?.report;
  const download = async () => {
    setDownloading(true);
    try {
      const res = await adminApi.orgOversightReportCsv({ from, to });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `blood-banks-${from}-to-${to}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setDownloading(false);
    }
  };
  return (
    <>
      <div className="row" style={{ gap: 8, marginBottom: 14, alignItems: "flex-end", flexWrap: "wrap" }}>
        <label className="field" style={{ margin: 0 }}><span className="muted" style={{ fontSize: 12 }}>From</span><input className="input" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="field" style={{ margin: 0 }}><span className="muted" style={{ fontSize: 12 }}>To</span><input className="input" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        <button className="btn btn-outline" onClick={download} disabled={downloading || !r}>{downloading ? "Preparing…" : "Download CSV"}</button>
      </div>
      {load.loading && !r ? <div className="card"><SkeletonRows rows={4} cols={4} /></div>
        : load.error ? <Empty icon="alert" title="Couldn't load the report" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />
        : r ? (
          <>
            <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", marginBottom: 16 }}>
              <Stat label="Reservations" value={r.totals.reservations} hint={`${r.totals.fulfilled} handed over`} />
              <Stat label="Handed over" value={r.totals.fulfilmentRate == null ? "—" : `${r.totals.fulfilmentRate}%`} tone="ok" />
              <Stat label="Median time to answer" value={minutes(r.totals.medianAnswerMinutes)} tone={r.totals.medianAnswerMinutes != null && r.totals.medianAnswerMinutes > 120 ? "hot" : undefined} />
              <Stat label="Expired unanswered or uncollected" value={r.totals.expired} tone={r.totals.expired ? "warn" : undefined} />
              <Stat label="Units issued" value={r.totals.unitsIssued} />
              <Stat label="Units discarded" value={r.totals.unitsDiscarded} />
              <Stat label="Units expired in stock" value={r.totals.unitsExpired} tone={r.totals.unitsExpired ? "warn" : undefined} />
              <Stat label="Newly verified" value={r.totals.newlyVerified} hint={`${r.totals.organizations} verified, ${r.totals.suspended} suspended`} />
            </div>
            {Object.keys(r.totals.declineReasons).length > 0 && (
              <div className="card" style={{ marginBottom: 16 }}>
                <strong>Why reservations were declined</strong>
                <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                  {Object.entries(r.totals.declineReasons).map(([k, n]) => <span key={k} className="badge badge-muted">{DECLINE_LABEL[k] || k}: {n}</span>)}
                </div>
              </div>
            )}
            <div className="card" style={{ padding: 0, overflowX: "auto" }}>
              <table className="table">
                <thead><tr><th>Blood bank</th><th>Reservations</th><th>Handed over</th><th>Declined</th><th>Expired</th><th>Median answer</th><th>Issued</th><th>Discarded</th><th>Expired units</th></tr></thead>
                <tbody>
                  {r.rows.map((x) => (
                    <tr key={x.id}>
                      <td><strong>{x.name}</strong>{x.status !== "verified" && <span className="badge badge-coral" style={{ marginLeft: 6 }}>{x.status}</span>}<div className="faint" style={{ fontSize: 12 }}>{x.province} · {x.branches} branch{x.branches === 1 ? "" : "es"}</div></td>
                      <td className="num">{x.reservations}</td>
                      <td className="num">{x.fulfilled}</td>
                      <td className="num">{x.declined}</td>
                      <td className="num">{x.unanswered}</td>
                      <td className="num">{minutes(x.medianAnswerMinutes)}</td>
                      <td className="num">{x.unitsIssued}</td>
                      <td className="num">{x.unitsDiscarded}</td>
                      <td className="num">{x.unitsExpired}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
    </>
  );
}
