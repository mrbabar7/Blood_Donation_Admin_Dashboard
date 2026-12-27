import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useRealtime } from "../context/RealtimeContext";
import { useLiveRefresh } from "../context/useLiveRefresh";
import { Empty, PageHeader, Pager, SkeletonRows, Stat, Tabs, useLoad } from "../ui/kit";
import { dayTime, errMsg, fmtDate, timeAgo } from "../ui/format";
import { useToast } from "../ui/overlays";
import { RequestLink } from "../components/OrganizationStanding";
import { ListData, REASON_LABEL, flagClass, flagLabel } from "./BloodBankOversight";
import { LICENCE_KIND_LABEL } from "./bloodBankForm";

// The Blood Banks pages that look across every bank: Overview, Licences, Stock health and
// Activity. Read-only; what can be done about something is on the bank's own page.

type Bank = { id: string; name: string; status: string };
type Paged<T> = { items: T[]; total: number; page: number; limit: number };
type LicenceRow = { branchId: string; branchName: string; city: string; bank: Bank; number: string; kind: string; expiryDate: string; daysLeft: number | null; state: "valid" | "expiring" | "expired"; renewal: { id: string; status: string } | null };
type LicenceData = Paged<LicenceRow> & { totals: { valid: number; expiring: number; expired: number; renewals: number } };
type StockIssue = "never_set" | "stale" | "expiring" | "empty";
type StockRow = { branchId: string; branchName: string; city: string; bank: Bank; free: number; held: number; testing: number; expiring: number; byGroup: Record<string, number>; updatedAt: string | null; issues: StockIssue[] };
type StockData = Paged<StockRow> & { totals: { branches: number; units: number } & Record<StockIssue, number> };
export type BankActivity = { id: string; type: string; actorType: string; actorName: string; at: string; branchName?: string; data: Record<string, any> };

const bankPath = (id: string) => `/blood-banks/organizations/${id}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function BankCell({ bank, branch, city }: { bank: Bank; branch: string; city: string }) {
  return <><strong>{bank.name}</strong>{bank.status === "suspended" && <span className="badge badge-coral" style={{ marginInlineStart: 6 }}>Suspended</span>}<div className="faint" style={{ fontSize: 13 }}>{branch}, {city}</div></>;
}

/** A table in a card, with its loading, error and empty states. */
function Table({ load, empty, head, children }: { load: { data: unknown; loading: boolean; error: string; reload: () => void }; empty: string; head: string[]; children: React.ReactNode[] }) {
  return (
    <div className="card card-flush">
      {load.error ? <Empty icon="alert" title="Couldn't load this" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />
        : !load.data ? <div style={{ padding: 16 }}><SkeletonRows rows={5} cols={head.length} /></div>
        : children.length === 0 ? <Empty icon="inbox" title="Nothing here" hint={empty} />
        : <div className="table-wrap"><table className="table"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>}
    </div>
  );
}

export function BloodBanksOverview() {
  const navigate = useNavigate();
  const { hasPermission } = useAdminAuth();
  const { live } = useRealtime();
  const load = useLoad(async () => {
    const [banks, licences, stock] = await Promise.all([adminApi.orgOversight({}), adminApi.bloodBankLicences({}), adminApi.bloodBankStock({})]);
    return { banks: banks.data as ListData, licences: licences.data as LicenceData, stock: stock.data as StockData };
  }, []);
  useLiveRefresh("verification", load.reload);
  const d = load.data;
  const worrying = (d?.banks.items || []).filter((b) => b.flags.some((f) => f.severity !== "info"));
  const tile = (to: string, stat: React.ReactElement) => <Link to={to} style={{ color: "inherit", display: "grid" }}>{stat}</Link>;
  const n = (value: number | undefined) => (value === undefined ? "—" : value);
  return (
    <div>
      <PageHeader title="Overview" subtitle="What needs you today, across every blood bank." />
      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))", marginBottom: 20 }}>
        {hasPermission("approve_verification") && tile("/blood-banks/applications", <Stat label="Applications to review" value={n(live?.pendingBloodBanks)} hint="New, or waiting for a second person" />)}
        {tile("/blood-banks/organizations", <Stat label="Blood banks" value={n(d?.banks.totals.organizations)} hint={d?.banks.totals.suspended ? `${d.banks.totals.suspended} suspended` : "None suspended"} />)}
        {tile("/blood-banks/requests", <Stat label="Requests waiting" value={n(d?.banks.totals.waitingRequests)} hint={d ? `${d.banks.totals.slowRequests} for 2 hours or more` : undefined} />)}
        {tile("/blood-banks/licences?state=expiring", <Stat label="Licences ending soon" value={n(d?.licences.totals.expiring)} hint={d ? `${d.licences.totals.expired} already expired` : undefined} />)}
        {tile("/blood-banks/stock?issue=stale", <Stat label="Stock not updated" value={d ? d.stock.totals.stale + d.stock.totals.never_set : "—"} hint={d ? `of ${plural(d.stock.totals.branches, "branch", "branches")}` : undefined} />)}
        {tile("/blood-banks/stock?issue=expiring", <Stat label="Branches with bags expiring" value={n(d?.stock.totals.expiring)} hint="Within 3 days" />)}
      </div>
      <h2 className="card-title" style={{ marginBottom: 12 }}>Needs attention</h2>
      <Table load={load} empty="No blood bank needs attention." head={["Blood bank", "What", "Requests"]}>
        {worrying.slice(0, 10).map((b) => (
          <tr key={b.id} className="clickable" onClick={() => navigate(bankPath(b.id))}>
            <td><strong>{b.name}</strong><div className="faint" style={{ fontSize: 13 }}>{b.province}</div></td>
            <td><div className="blood-row">{b.flags.filter((f) => f.severity !== "info").map((f) => <span key={f.code} className={`badge ${flagClass(f)}`}>{flagLabel(f)}</span>)}</div></td>
            <td className="num">{b.pending} waiting</td>
          </tr>
        ))}
      </Table>
      {worrying.length > 10 && <div style={{ marginTop: 12 }}><Link to="/blood-banks/organizations">See all {worrying.length}</Link></div>}
    </div>
  );
}

const DAYS = (d: number | null) => (d === null ? "" : d <= 0 ? (d === 0 ? "Ended today" : `Ended ${plural(-d, "day")} ago`) : `${plural(d, "day")} left`);
const LICENCE_STATE = { valid: { label: "Valid", cls: "badge-success" }, expiring: { label: "Ends soon", cls: "badge-amber" }, expired: { label: "Expired", cls: "badge-coral" } };
const RENEWAL: Record<string, string> = { draft: "Being prepared", submitted: "To review" };

export function BloodBankLicences() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const state = params.get("state") || "";
  const [page, setPage] = useState(1);
  const load = useLoad<LicenceData>(() => adminApi.bloodBankLicences({ state: state || undefined, page }).then((r) => r.data), [state, page]);
  useLiveRefresh("verification", load.reload);
  const t = load.data?.totals;
  return (
    <div>
      <PageHeader title="Licences" subtitle="The PBTA licence of every branch, the one that ends first on top. A branch whose licence has expired is hidden until a renewal is approved." />
      <Tabs value={state} onChange={(s) => { setParams(s ? { state: s } : {}); setPage(1); }} items={[
        { key: "", label: "All" }, { key: "expiring", label: "Ends within 30 days", count: t?.expiring, hot: true }, { key: "expired", label: "Expired", count: t?.expired, hot: true },
        { key: "renewal", label: "Renewal sent", count: t?.renewals },
      ]} />
      <Table load={load} empty={state ? "No branch is in this state." : "Branches appear here once their bank is approved."} head={["Blood bank", "Licence", "Ends", "State", "Renewal"]}>
        {(load.data?.items || []).map((r) => (
          <tr key={r.branchId} className="clickable" onClick={() => navigate(bankPath(r.bank.id))}>
            <td><BankCell bank={r.bank} branch={r.branchName} city={r.city} /></td>
            <td><span className="num">{r.number}</span>{r.kind && <div className="faint" style={{ fontSize: 13 }}>{LICENCE_KIND_LABEL[r.kind] || r.kind}</div>}</td>
            <td>{fmtDate(r.expiryDate)}<div className="faint" style={{ fontSize: 13 }}>{DAYS(r.daysLeft)}</div></td>
            <td><span className={`badge ${LICENCE_STATE[r.state].cls}`}>{LICENCE_STATE[r.state].label}</span></td>
            <td onClick={(e) => e.stopPropagation()}>{r.renewal ? <RequestLink id={r.renewal.id}>{RENEWAL[r.renewal.status] || r.renewal.status}</RequestLink> : <span className="faint">None</span>}</td>
          </tr>
        ))}
      </Table>
      {load.data && load.data.total > load.data.limit && <Pager page={page} totalPages={Math.ceil(load.data.total / load.data.limit)} total={load.data.total} onPage={setPage} />}
    </div>
  );
}

const GROUPS = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];
const ISSUE: Record<StockIssue, { label: (r: StockRow) => string; cls: string }> = {
  never_set: { label: () => "Never set", cls: "badge-coral" },
  stale: { label: () => "Not updated for 3 days", cls: "badge-amber" },
  empty: { label: () => "Nothing to give", cls: "badge-coral" },
  expiring: { label: (r) => `${plural(r.expiring, "bag")} expiring`, cls: "badge-amber" },
};

export function BloodBankStockHealth() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const issue = params.get("issue") || "";
  const [page, setPage] = useState(1);
  const load = useLoad<StockData>(() => adminApi.bloodBankStock({ issue: issue || undefined, page }).then((r) => r.data), [issue, page]);
  const t = load.data?.totals;
  return (
    <div>
      <PageHeader title="Stock health" subtitle="How fresh each branch's stock record is, and what it can give. The branch that updated longest ago is on top." />
      <Tabs value={issue} onChange={(s) => { setParams(s ? { issue: s } : {}); setPage(1); }} items={[
        { key: "", label: "All branches", count: t?.branches }, { key: "never_set", label: "Never set", count: t?.never_set, hot: true }, { key: "stale", label: "Not updated", count: t?.stale, hot: true },
        { key: "expiring", label: "Bags expiring", count: t?.expiring }, { key: "empty", label: "Nothing to give", count: t?.empty },
      ]} />
      <Table load={load} empty={issue ? "No branch has this problem." : "Branches appear here once their bank is approved."} head={["Blood bank", "State", "Free to give", "Whole blood and red cells", "Last update"]}>
        {(load.data?.items || []).map((r) => (
          <tr key={r.branchId} className="clickable" onClick={() => navigate(bankPath(r.bank.id))}>
            <td><BankCell bank={r.bank} branch={r.branchName} city={r.city} /></td>
            <td><div className="blood-row">{r.issues.length === 0 ? <span className="badge badge-success">Good</span> : r.issues.map((i) => <span key={i} className={`badge ${ISSUE[i].cls}`}>{ISSUE[i].label(r)}</span>)}</div></td>
            <td className="num">{plural(r.free, "bag")}<div className="faint" style={{ fontSize: 13 }}>{r.held} held, {r.testing} in testing</div></td>
            <td className="num">{GROUPS.filter((g) => r.byGroup[g]).map((g) => `${g.replace("-", "−")} ${r.byGroup[g]}`).join(", ") || <span className="faint">None</span>}</td>
            <td title={r.updatedAt ? fmtDate(r.updatedAt, true) : undefined}>{r.updatedAt ? timeAgo(r.updatedAt) : "Never"}</td>
          </tr>
        ))}
      </Table>
      {load.data && load.data.total > load.data.limit && <Pager page={page} totalPages={Math.ceil(load.data.total / load.data.limit)} total={load.data.total} onPage={setPage} />}
    </div>
  );
}

const WHAT: Record<string, string> = {
  blood_request_received: "A request came in", blood_request_answered: "The person answered a question", blood_request_question: "Asked the person a question", blood_request_held: "Held blood",
  blood_request_ready: "Blood is ready to collect", blood_request_bags_changed: "Changed the held bags", blood_request_extended: "Gave more time to collect", blood_request_collected: "Handed over blood",
  blood_request_declined: "Declined a request", blood_request_not_answered: "A request was not answered in time", blood_request_not_collected: "Held blood was not collected",
  blood_request_cancelled: "The person cancelled a request", blood_request_bank_unavailable: "A request ended because the bank stopped taking requests",
  blood_received: "Added blood", blood_cleared: "Cleared blood for use", blood_discarded: "Discarded blood", blood_transferred: "Moved blood to another branch", blood_times_changed: "Changed the request times",
  branch_updated: "Changed branch details", branch_closed: "Closed a branch", branch_paused: "Paused the branch", branch_resumed: "Resumed the branch",
  member_invited: "Invited someone", member_joined: "Joined the team", invitation_declined: "Declined an invitation", member_changed: "Changed someone's role", member_removed: "Removed someone from the team", member_left_self: "Left the team",
};
export const activityWhat = (a: BankActivity) => {
  const d = a.data || {};
  const text = WHAT[a.type] || a.type.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  const detail = [d.bloodGroup ? `${d.units ? `${d.units} ` : ""}${d.bloodGroup}` : "", d.number || "", d.targetName || "", REASON_LABEL[d.reason] || ""].filter(Boolean).join(", ");
  return detail ? `${text}: ${detail}` : text;
};
export const activityWho = (a: BankActivity) => a.actorName || (a.actorType === "admin" ? "Our team" : "");

export function BloodBankActivityPage() {
  const toast = useToast();
  const [more, setMore] = useState<{ items: (BankActivity & { bank: Bank })[]; hasMore: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useLoad<{ items: (BankActivity & { bank: Bank })[]; hasMore: boolean }>(() => adminApi.bloodBankActivity({}).then((r) => { setMore(null); return r.data; }), []);
  const items = [...(load.data?.items || []), ...(more?.items || [])];
  const next = async () => {
    setBusy(true);
    try {
      const r = await adminApi.bloodBankActivity({ before: items[items.length - 1]?.id });
      setMore((m) => ({ items: [...(m?.items || []), ...r.data.items], hasMore: r.data.hasMore }));
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div>
      <PageHeader title="Activity" subtitle="What happened at every blood bank, the newest first." actions={<button className="btn btn-outline" disabled={load.loading} onClick={load.reload}>Refresh</button>} />
      <Table load={load} empty="Nothing has happened yet." head={["When", "Blood bank", "What", "Who"]}>
        {items.map((a) => (
          <tr key={a.id}>
            <td title={timeAgo(a.at)} style={{ whiteSpace: "nowrap" }}>{dayTime(a.at)}</td>
            <td><Link to={bankPath(a.bank.id)}><strong>{a.bank.name}</strong></Link>{a.branchName && <div className="faint" style={{ fontSize: 13 }}>{a.branchName}</div>}</td>
            <td>{activityWhat(a)}</td>
            <td className="muted">{activityWho(a) || "Automatic"}</td>
          </tr>
        ))}
      </Table>
      {(more ? more.hasMore : load.data?.hasMore) && <button className="btn btn-outline" style={{ marginTop: 12 }} disabled={busy} onClick={next}>{busy ? "Loading…" : "Show more"}</button>}
    </div>
  );
}
