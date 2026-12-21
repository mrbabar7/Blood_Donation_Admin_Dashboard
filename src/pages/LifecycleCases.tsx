import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import Icon from "../ui/Icon";
import { Empty, PageHeader, Pager, Segmented, SkeletonRows, Stat, Tabs, useLoad } from "../ui/kit";
import { useConfirm, useToast } from "../ui/overlays";
import { errMsg, timeAgo } from "../ui/format";
import { V2StatusBadge, type V2Row } from "../components/LifecycleRequestsPanel";

// Needs Attention cases of the new Request Lifecycle (FD 12, 13): the queue, appeals
// waiting for a different Admin, and non-cooperation restrictions.
type View = "open" | "mine" | "unassigned" | "appeals" | "closed";
type CaseRow = {
  id: string; cardId: string; reason: string; status: string; openedAt: string; lastActivityAt: string | null;
  assignedAdmin: { id: string; name: string } | null; outcome: { status: string; name: string; at: string } | null;
  pendingAppeals: number; legalHold: boolean; request: V2Row | null;
};
type Restriction = {
  id: string; userId: string; role: string; caseId: string; from: string; until: string; active: boolean;
  createdBy: { id: string; name: string }; liftedAt: string | null; liftedBy: { id: string; name: string } | null; liftReason: string;
  appeal: { status: string; at: string; reason: string } | null;
};

export const REASONS: Record<string, string> = {
  failure_disputed: "Failure report disputed",
  failure_unanswered: "Failure report not answered in 24h",
  no_outcome_72h: "No outcome 72h after Donation Started",
};

const VIEWS: { key: View; label: string }[] = [
  { key: "open", label: "All open" },
  { key: "mine", label: "Assigned to me" },
  { key: "unassigned", label: "Unassigned" },
  { key: "appeals", label: "Appeals" },
  { key: "closed", label: "Closed" },
];

export default function LifecycleCases() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "restrictions" ? "restrictions" : "cases";
  return (
    <div>
      <PageHeader title="Request cases" subtitle="Needs Attention cards of the new request lifecycle: contact the parties, review evidence, record the outcome and decide appeals." />
      <Tabs value={tab} onChange={(t) => setParams(t === "cases" ? {} : { tab: t })} items={[{ key: "cases", label: "Cases", icon: "alert" }, { key: "restrictions", label: "Restrictions", icon: "ban" }]} />
      <div style={{ marginTop: 16 }}>{tab === "cases" ? <CaseQueue /> : <Restrictions />}</div>
    </div>
  );
}

function CaseQueue() {
  const navigate = useNavigate();
  const [view, setView] = useState<View>("open");
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [view]);
  const list = useLoad<{ cases: CaseRow[]; counts: Record<string, number>; pagination: { totalPages: number; total: number } }>(
    () => adminApi.listCases({ view, page, limit: 20 }).then((r) => r.data), [view, page]);
  useLiveRefresh("requests", list.reload);
  const d = list.data;
  return (
    <>
      {d && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 12, marginBottom: 16 }}>
          <Stat label="Open cases" value={d.counts.open} tone={d.counts.open ? "hot" : undefined} />
          <Stat label="Assigned to me" value={d.counts.mine} />
          <Stat label="Unassigned" value={d.counts.unassigned} tone={d.counts.unassigned ? "warn" : undefined} />
          <Stat label="Appeals waiting" value={d.counts.appeals} tone={d.counts.appeals ? "warn" : undefined} hint="Decided by an Admin other than the one who recorded the outcome" />
        </div>
      )}
      <div className="toolbar">
        <Segmented<View> value={view} onChange={setView} items={VIEWS.map((v) => ({ key: v.key, label: v.label }))} />
        <div className="spacer" />
        {d && <span className="muted num" style={{ fontSize: 13 }}>{d.pagination.total.toLocaleString()} case{d.pagination.total === 1 ? "" : "s"}</span>}
      </div>
      <div className="card card-flush">
        {list.loading && !d ? <SkeletonRows rows={6} cols={6} />
          : list.error ? <Empty icon="alert" title="Couldn't load cases" hint={list.error} action={<button className="btn btn-outline" onClick={list.reload}>Try again</button>} />
          : !d || d.cases.length === 0 ? <Empty icon="checks" title="No cases in this view" hint="A case opens when a donation is reported as not happened and disputed, goes unanswered, or has no outcome 72 hours after Donation Started." />
          : (
            <>
              <div className="table-wrap"><table>
                <thead><tr><th>Case</th><th>Why</th><th>Seeker · Donor</th><th>Card</th><th>Assigned</th><th>Opened</th><th>Outcome</th><th /></tr></thead>
                <tbody>{d.cases.map((c) => (
                  <tr key={c.id} className="clickable" onClick={() => navigate(`/cases/${c.id}`)}>
                    <td><code>#{c.id.slice(-6).toUpperCase()}</code>{c.legalHold ? <span className="badge badge-indigo" style={{ marginLeft: 6 }}>Legal hold</span> : null}</td>
                    <td style={{ fontSize: 13 }}>{REASONS[c.reason] || c.reason}</td>
                    <td style={{ fontWeight: 600 }}>{c.request ? `${c.request.seeker.name || "—"} · ${c.request.donor.name || "—"}` : "—"}</td>
                    <td>{c.request ? <V2StatusBadge row={c.request} /> : "—"}</td>
                    <td>{c.assignedAdmin ? c.assignedAdmin.name : <span className="badge badge-amber">Unassigned</span>}</td>
                    <td className="faint" style={{ whiteSpace: "nowrap" }}>{timeAgo(c.openedAt)}</td>
                    <td>{c.outcome ? c.outcome.name : <span className="faint">—</span>}{c.pendingAppeals ? <div><span className="badge badge-coral">Appeal waiting</span></div> : null}</td>
                    <td style={{ textAlign: "right" }}><Icon name="chevright" size={15} style={{ color: "var(--text-faint)" }} /></td>
                  </tr>
                ))}</tbody>
              </table></div>
              <Pager page={page} totalPages={d.pagination.totalPages} total={d.pagination.total} onPage={setPage} />
            </>
          )}
      </div>
    </>
  );
}

function Restrictions() {
  const navigate = useNavigate();
  const toast = useToast();
  const { confirm } = useConfirm();
  const [view, setView] = useState<"active" | "appeals" | "all">("active");
  const list = useLoad<{ restrictions: Restriction[] }>(() => adminApi.listRestrictions(view).then((r) => r.data), [view]);
  const run = async (p: Promise<unknown>, ok: string) => {
    try { await p; toast.success(ok); list.reload(); } catch (e) { toast.error(errMsg(e)); }
  };
  const lift = async (r: Restriction) => {
    if (await confirm({ title: "Lift this restriction?", message: `The ${r.role} can use the app normally again at once.`, confirmLabel: "Lift restriction" })) run(adminApi.liftRestriction(r.id, "Lifted by Admin"), "Restriction lifted");
  };
  const d = list.data;
  return (
    <>
      <div className="toolbar">
        <Segmented value={view} onChange={setView} items={[{ key: "active", label: "In force" }, { key: "appeals", label: "Appeals" }, { key: "all", label: "All" }]} />
        <span className="muted" style={{ fontSize: 13 }}>7 days from case closure, only for a party recorded as silent. Never automatic.</span>
      </div>
      <div className="card card-flush">
        {list.loading && !d ? <SkeletonRows rows={5} cols={6} />
          : list.error ? <Empty icon="alert" title="Couldn't load restrictions" hint={list.error} />
          : !d || d.restrictions.length === 0 ? <Empty icon="checks" title="No restrictions in this view" />
          : (
            <div className="table-wrap"><table>
              <thead><tr><th>Party</th><th>Case</th><th>Until</th><th>Applied by</th><th>Status</th><th>Appeal</th><th /></tr></thead>
              <tbody>{d.restrictions.map((r) => (
                <tr key={r.id}>
                  <td style={{ textTransform: "capitalize", fontWeight: 600 }}>{r.role}</td>
                  <td><button className="btn btn-ghost btn-sm" onClick={() => navigate(`/cases/${r.caseId}`)}>#{r.caseId.slice(-6).toUpperCase()}</button></td>
                  <td className="num">{new Date(r.until).toLocaleString()}</td>
                  <td>{r.createdBy.name || "—"}</td>
                  <td>{r.active ? <span className="badge badge-coral">In force</span> : r.liftedAt ? <span className="badge badge-muted">Lifted{r.liftedBy ? ` by ${r.liftedBy.name}` : ""}</span> : <span className="badge badge-muted">Ended</span>}</td>
                  <td style={{ fontSize: 13 }}>{r.appeal ? <><span className={`badge ${r.appeal.status === "pending" ? "badge-amber" : "badge-muted"}`}>{r.appeal.status}</span><div className="faint" style={{ fontSize: 12, maxWidth: 260 }}>{r.appeal.reason}</div></> : <span className="faint">—</span>}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    {r.appeal?.status === "pending" && (
                      <>
                        <button className="btn btn-outline btn-sm" onClick={() => run(adminApi.decideRestrictionAppeal(r.id, "uphold"), "Appeal decided: restriction stays")}>Keep</button>{" "}
                        <button className="btn btn-primary btn-sm" onClick={() => run(adminApi.decideRestrictionAppeal(r.id, "lift"), "Appeal accepted: restriction lifted")}>Accept appeal</button>{" "}
                      </>
                    )}
                    {r.active && r.appeal?.status !== "pending" && <button className="btn btn-outline btn-sm" onClick={() => lift(r)}>Lift</button>}
                  </td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
      </div>
    </>
  );
}
