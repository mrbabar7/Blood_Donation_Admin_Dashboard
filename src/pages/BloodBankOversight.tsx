import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import { Empty, PageHeader, Pager, SearchInput, SkeletonRows, Stat, Tabs, useDebounced, useLoad } from "../ui/kit";
import { useToast } from "../ui/overlays";
import { errMsg, fmtDate, timeAgo } from "../ui/format";

// Oversight of verified blood banks (F9): what needs attention across all of them, the
// blood requests they receive, and a report for a period with a CSV export. Read-only;
// suspending and reinstating stay on the application page.
export type Flag = { code: string; severity: "critical" | "warning" | "info"; data: Record<string, any> };
type Row = {
  id: string; applicationId: string; name: string; legalName: string; province: string; status: string; standing?: string; verifiedAt: string | null; ownerName: string;
  branches: number; listed: number; team: number; licenceDaysLeft: number | null; oldestStockAt: number | null; pending: number; held: number; slow: number; unitsInStock: number; flags: Flag[];
};
type ListData = { items: Row[]; total: number; page: number; limit: number; totals: { organizations: number; suspended: number; needsAttention: number; waitingRequests: number; slowRequests: number } };
type RequestRow = {
  id: string; number: string; organizationId: string; bankName: string; branchName: string; bloodGroup: string; component: string; units: number; urgency: string;
  status: string; closedReason: string; createdAt: string; answerMinutes: number | null;
};
type ReportRow = {
  id: string; name: string; province: string; status: string; branches: number; requests: number; answered: number; collected: number; notProvided: number; notAnswered: number; notCollected: number; cancelled: number;
  medianAnswerMinutes: number | null; unitsReceived: number; unitsIssued: number; unitsDiscarded: number; unitsExpired: number;
};
type Report = {
  period: { from: string; to: string };
  totals: { organizations: number; suspended: number; newlyVerified: number; requests: number; collected: number; collectedRate: number | null; notProvided: number; notAnswered: number; notCollected: number; medianAnswerMinutes: number | null; unitsIssued: number; unitsDiscarded: number; unitsExpired: number; notProvidedReasons: Record<string, number> };
  rows: ReportRow[];
};

export function flagLabel(f: Flag): string {
  const d = f.data || {};
  switch (f.code) {
    case "SUSPENDED": return d.reason === "licence_expired" ? "Suspended: licence expired" : d.reason === "owner_left" ? "Suspended: owner left" : "Suspended";
    case "LICENCE_EXPIRED": return "A branch licence has expired";
    case "LICENCE_EXPIRING": return `Licence expires in ${d.days} day${d.days === 1 ? "" : "s"}`;
    case "SLOW_ANSWERS": return `${d.count} request${d.count === 1 ? "" : "s"} unanswered for 2+ hours`;
    case "STOCK_NEVER_SET": return "Stock never set";
    case "STOCK_STALE": return `Stock not updated for ${d.days} days`;
    case "BRANCH_HIDDEN": return `${d.hidden} branch${d.hidden === 1 ? "" : "es"} hidden from search`;
    default: return f.code;
  }
}
export const flagClass = (f: Flag) => (f.severity === "critical" ? "badge-coral" : f.severity === "warning" ? "badge-amber" : "badge-muted");
export const REQUEST_STATUS: Record<string, { label: string; cls: string }> = {
  sent: { label: "New", cls: "badge-amber" },
  checking: { label: "Being checked", cls: "badge-amber" },
  needs_info: { label: "Waiting for the person", cls: "badge-muted" },
  held: { label: "Held", cls: "badge-teal" },
  ready: { label: "Ready to collect", cls: "badge-teal" },
  collected: { label: "Collected", cls: "badge-success" },
  cancelled: { label: "Cancelled", cls: "badge-muted" },
  not_provided: { label: "Not provided", cls: "badge-muted" },
  not_answered: { label: "Not answered", cls: "badge-coral" },
  not_collected: { label: "Not collected", cls: "badge-muted" },
};
export const REASON_LABEL: Record<string, string> = {
  no_stock: "Not in stock", needs_doctor_paper: "Needs a doctor's request form", cannot_reach: "Couldn't reach the person", outside_hours: "Outside hours", bag_problem: "Problem with the bag", other: "Other",
  bank_unavailable: "Bank stopped taking requests", no_reply_to_bank: "The person didn't answer a question", bank_did_not_answer: "The bank didn't answer", account_closed: "The person closed their account", unspecified: "Not given",
};
const COMPONENT: Record<string, string> = { whole_blood: "Whole blood", red_cells: "Red cells", platelets: "Platelets", plasma: "Plasma", cryo: "Cryoprecipitate", not_sure: "Component not sure" };
const FLAGS = ["SUSPENDED", "LICENCE_EXPIRED", "LICENCE_EXPIRING", "SLOW_ANSWERS", "STOCK_NEVER_SET", "STOCK_STALE", "BRANCH_HIDDEN"];
export const minutes = (m: number | null | undefined) => (m == null ? "—" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);
const isoDay = (offset: number) => new Date(Date.now() + 5 * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);

type Tab = "attention" | "requests" | "report";

export default function BloodBankOversight() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "attention";
  return (
    <div>
      <PageHeader title="Verified blood banks" subtitle="How verified blood banks are doing: licences, stock, blood requests and what needs your attention." />
      <Tabs value={tab} onChange={(t) => setParams({ tab: t })} items={[
        { key: "attention", label: "Blood banks" },
        { key: "requests", label: "Requests" },
        { key: "report", label: "Report" },
      ]} />
      <div style={{ marginTop: 14 }}>
        {tab === "attention" && <BanksTab />}
        {tab === "requests" && <RequestsTab />}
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
        <Stat label="Requests waiting" value={totals ? totals.waitingRequests : "—"} />
        <Stat label="Waiting 2+ hours" value={totals ? totals.slowRequests : "—"} tone={totals && totals.slowRequests ? "hot" : undefined} />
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
              <thead><tr><th>Blood bank</th><th>Needs attention</th><th>Branches</th><th>Team</th><th>Requests</th><th>Units in stock</th></tr></thead>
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

function RequestsTab() {
  const navigate = useNavigate();
  const [status, setStatus] = useState("");
  const [pages, setPages] = useState<RequestRow[][]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const load = useLoad<{ items: RequestRow[]; hasMore: boolean }>(() => adminApi.orgOversightBloodRequests({ status: status || undefined }).then((r) => {
    setPages([]);
    setHasMore(r.data.hasMore);
    return r.data;
  }), [status]);
  const items = [...(load.data?.items || []), ...pages.flat()];
  const more = async () => {
    setLoadingMore(true);
    try {
      const r = await adminApi.orgOversightBloodRequests({ status: status || undefined, before: items[items.length - 1]?.id });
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
          {Object.entries(REQUEST_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <span className="faint" style={{ fontSize: 12.5 }}>Who asked, and how to reach them, stays with the blood bank's staff.</span>
      </div>
      <div className="card" style={{ padding: 0 }}>
        {load.loading && !load.data ? <div style={{ padding: 16 }}><SkeletonRows rows={6} cols={5} /></div>
          : load.error ? <Empty icon="alert" title="Couldn't load requests" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />
          : items.length === 0 ? <Empty icon="inbox" title="No requests" hint="Requests to verified blood banks appear here." />
          : (
            <table className="table">
              <thead><tr><th>Blood bank</th><th>Blood</th><th>Status</th><th>Answered in</th><th>Asked</th></tr></thead>
              <tbody>
                {items.map((r) => {
                  const st = REQUEST_STATUS[r.status] || { label: r.status, cls: "badge-muted" };
                  return (
                    <tr key={r.id} className="clickable" onClick={() => navigate(`/blood-banks/${r.organizationId}`)}>
                      <td>{r.bankName}<div className="faint" style={{ fontSize: 12 }}>{r.branchName} · {r.number}</div></td>
                      <td><strong>{r.bloodGroup}</strong> · {r.units} bag{r.units === 1 ? "" : "s"}<div className="faint" style={{ fontSize: 12 }}>{COMPONENT[r.component] || r.component}{r.urgency === "urgent" ? " · Urgent" : ""}</div></td>
                      <td>
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                        {REASON_LABEL[r.closedReason] && r.status !== "not_answered" && <div className="faint" style={{ fontSize: 12 }}>{REASON_LABEL[r.closedReason]}</div>}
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
              <Stat label="Requests" value={r.totals.requests} hint={`${r.totals.collected} collected`} />
              <Stat label="Collected" value={r.totals.collectedRate == null ? "—" : `${r.totals.collectedRate}%`} tone="ok" />
              <Stat label="Median time to answer" value={minutes(r.totals.medianAnswerMinutes)} tone={r.totals.medianAnswerMinutes != null && r.totals.medianAnswerMinutes > 120 ? "hot" : undefined} />
              <Stat label="Not answered" value={r.totals.notAnswered} tone={r.totals.notAnswered ? "warn" : undefined} hint={`${r.totals.notCollected} held but not collected`} />
              <Stat label="Units issued" value={r.totals.unitsIssued} />
              <Stat label="Units discarded" value={r.totals.unitsDiscarded} />
              <Stat label="Units expired in stock" value={r.totals.unitsExpired} tone={r.totals.unitsExpired ? "warn" : undefined} />
              <Stat label="Newly verified" value={r.totals.newlyVerified} hint={`${r.totals.organizations} verified, ${r.totals.suspended} suspended`} />
            </div>
            {Object.keys(r.totals.notProvidedReasons).length > 0 && (
              <div className="card" style={{ marginBottom: 16 }}>
                <strong>Why blood was not provided</strong>
                <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                  {Object.entries(r.totals.notProvidedReasons).map(([k, n]) => <span key={k} className="badge badge-muted">{REASON_LABEL[k] || k}: {n}</span>)}
                </div>
              </div>
            )}
            <div className="card" style={{ padding: 0, overflowX: "auto" }}>
              <table className="table">
                <thead><tr><th>Blood bank</th><th>Requests</th><th>Collected</th><th>Not provided</th><th>Not answered</th><th>Not collected</th><th>Median answer</th><th>Issued</th><th>Discarded</th><th>Expired units</th></tr></thead>
                <tbody>
                  {r.rows.map((x) => (
                    <tr key={x.id}>
                      <td><strong>{x.name}</strong>{x.status !== "verified" && <span className="badge badge-coral" style={{ marginLeft: 6 }}>{x.status}</span>}<div className="faint" style={{ fontSize: 12 }}>{x.province} · {x.branches} branch{x.branches === 1 ? "" : "es"}</div></td>
                      <td className="num">{x.requests}</td>
                      <td className="num">{x.collected}</td>
                      <td className="num">{x.notProvided}</td>
                      <td className="num">{x.notAnswered}</td>
                      <td className="num">{x.notCollected}</td>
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
