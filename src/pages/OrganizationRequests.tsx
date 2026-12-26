import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import { Empty, PageHeader, Pager, SkeletonRows, Tabs, useLoad } from "../ui/kit";
import { fmtDate, timeAgo } from "../ui/format";

// Licence renewals and ownership transfers sent by verified organizations (F2).
type Row = {
  id: string; type: "licence_renewal" | "ownership_transfer" | "new_branch"; status: string; organizationName: string; organizationStatus: string | null;
  requestedByName: string; targetName: string; approvalProposedBy: string; sentBack?: boolean; submittedAt: string | null; createdAt: string;
};
type Data = { items: Row[]; total: number; page: number; limit: number; counts: Record<string, number> };
type Tab = "open" | "awaiting_approval" | "waiting" | "closed";

export const REQUEST_TYPE_LABEL: Record<string, string> = { licence_renewal: "Licence renewal", ownership_transfer: "Ownership transfer", new_branch: "New branch" };
export const REQUEST_STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "Being prepared", cls: "badge-muted" },
  awaiting_acceptance: { label: "Waiting for new owner", cls: "badge-muted" },
  submitted: { label: "To review", cls: "badge-amber" },
  approved: { label: "Approved", cls: "badge-success" },
  rejected: { label: "Rejected", cls: "badge-coral" },
  cancelled: { label: "Cancelled", cls: "badge-muted" },
  declined: { label: "Declined by new owner", cls: "badge-muted" },
};

export default function OrganizationRequests() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "open";
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const load = useLoad<Data>(() => adminApi.orgRequests({ tab, type: type || undefined, page }).then((r) => r.data), [tab, type, page]);
  useLiveRefresh("verification", load.reload);
  const counts = load.data?.counts || {};
  const items = load.data?.items || [];
  const totalPages = load.data ? Math.max(1, Math.ceil(load.data.total / load.data.limit)) : 1;

  return (
    <div>
      <PageHeader title="Organization requests" subtitle="Licence renewals, ownership transfers and new branches from verified organizations. Ownership transfers need two admins." />
      <Tabs value={tab} onChange={(t) => { setParams({ tab: t }); setPage(1); }} items={[
        { key: "open", label: "To review", count: counts.open, hot: true },
        { key: "awaiting_approval", label: "Needs second approval", count: counts.awaiting_approval, hot: true },
        { key: "waiting", label: "Waiting for organization", count: counts.waiting },
        { key: "closed", label: "Closed", count: counts.closed },
      ]} />
      <div className="row" style={{ gap: 8, margin: "12px 0" }}>
        <select className="select" style={{ width: 220 }} value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
          <option value="">All request types</option>
          <option value="licence_renewal">Licence renewals</option>
          <option value="ownership_transfer">Ownership transfers</option>
          <option value="new_branch">New branches</option>
        </select>
      </div>
      <div className="card" style={{ padding: 0 }}>
        {load.loading && !load.data ? <div style={{ padding: 16 }}><SkeletonRows rows={5} cols={5} /></div>
          : load.error ? <Empty icon="alert" title="Couldn't load requests" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />
          : items.length === 0 ? <Empty icon="inbox" title="Nothing here" hint="New requests appear as organizations send them." />
          : (
            <table className="table">
              <thead><tr><th>Organization</th><th>Request</th><th>Status</th><th>From</th><th>Sent</th></tr></thead>
              <tbody>
                {items.map((r) => {
                  const st = REQUEST_STATUS[r.status] || { label: r.status, cls: "badge-muted" };
                  return (
                    <tr key={r.id} className="clickable" onClick={() => navigate(`/organization-requests/${r.id}`)}>
                      <td><strong>{r.organizationName}</strong>{r.organizationStatus === "suspended" && <span className="badge badge-coral" style={{ marginLeft: 6 }}>Suspended</span>}</td>
                      <td>{REQUEST_TYPE_LABEL[r.type]}{r.targetName ? <div className="faint" style={{ fontSize: 12 }}>To {r.targetName}</div> : null}</td>
                      <td><span className={`badge ${st.cls}`}>{st.label}</span>{r.approvalProposedBy && <div className="faint" style={{ fontSize: 12 }}>Proposed by {r.approvalProposedBy}</div>}{r.status === "submitted" && r.sentBack && !r.approvalProposedBy && <div style={{ fontSize: 12, color: "var(--crimson)" }}>Sent back</div>}</td>
                      <td>{r.requestedByName}</td>
                      <td title={fmtDate(r.submittedAt || r.createdAt, true)}>{timeAgo(r.submittedAt || r.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
      </div>
      <Pager page={page} totalPages={totalPages} total={load.data?.total} onPage={setPage} />
    </div>
  );
}
