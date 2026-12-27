import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import Icon from "../ui/Icon";
import { Empty, PageHeader, Pager, SearchInput, SkeletonRows, Tabs, useDebounced, useLoad } from "../ui/kit";
import { fmtDate, timeAgo } from "../ui/format";
import { standingBadge } from "../components/OrganizationStanding";

// Applications waiting for review, being reviewed, and decided (feature F2).
export type QueueRow = {
  id: string; type?: string; status: string; organizationStatus: string | null; standing?: string | null; sentBack?: boolean; approvalProposedBy?: string; name: string; legalName: string; city: string; province: string;
  licenceNumber: string; licenceExpiry: string; submittedAt: string; resubmittedAt: string | null; waitingSince: string;
  flags: string[]; reviewer: string; video: { status: string; scheduledAt: string | null } | null; decidedAt: string | null;
};
type Data = { items: QueueRow[]; total: number; page: number; limit: number; counts: Record<string, number> };

type Tab = "new" | "in_review" | "awaiting_approval" | "video" | "waiting" | "approved" | "rejected" | "suspended" | "licence_expired" | "withdrawn";
const TABS: { key: Tab; label: string; hot?: boolean }[] = [
  { key: "new", label: "New", hot: true },
  { key: "in_review", label: "In review" },
  { key: "awaiting_approval", label: "Needs second approval", hot: true },
  { key: "video", label: "Video scheduled" },
  { key: "waiting", label: "Waiting for applicant" },
  { key: "approved", label: "Verified" },
  { key: "rejected", label: "Rejected" },
  { key: "suspended", label: "Suspended" },
  { key: "licence_expired", label: "Licence expired" },
  { key: "withdrawn", label: "Withdrawn" },
];

export const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  submitted: { label: "New", cls: "badge-amber" },
  in_review: { label: "In review", cls: "badge-indigo" },
  changes_requested: { label: "Waiting for applicant", cls: "badge-muted" },
  approved: { label: "Verified", cls: "badge-success" },
  rejected: { label: "Rejected", cls: "badge-coral" },
  withdrawn: { label: "Withdrawn", cls: "badge-muted" },
};

export const FLAG_LABEL: Record<string, string> = {
  SAME_ADDRESS: "Same address as another branch",
  NEARBY_BRANCH: "Another branch within 25 m",
};

export const ORG_TYPE_LABEL: Record<string, string> = { bloodbank: "Blood bank", ambulance: "Ambulance service", hospital: "Hospital" };

const daysSince = (iso?: string | null) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : 0);

/** The queue of blood banks, or the one of ambulance services and hospitals. */
export default function OrganizationApplications({ bloodBanks = false }: { bloodBanks?: boolean }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "new";
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 300);
  const load = useLoad<Data>(() => adminApi.orgApps({ tab, q: dq, type: bloodBanks ? "bloodbank" : type || "ambulance,hospital", page }).then((r) => r.data), [tab, dq, type, page]);
  useLiveRefresh("verification", load.reload);

  const counts = load.data?.counts || {};
  const items = load.data?.items || [];
  const totalPages = load.data ? Math.max(1, Math.ceil(load.data.total / load.data.limit)) : 1;
  const working = ["new", "in_review", "awaiting_approval", "video", "waiting"].includes(tab);

  return (
    <div>
      <PageHeader
        title={bloodBanks ? "Applications" : "Organization applications"}
        subtitle={bloodBanks ? "One person checks an application and holds the video call. A different person then decides. Only approved banks are public."
          : "Ambulance services and hospitals. Check each application, hold the video verification call, then approve, reject or ask for corrections. Only verified organizations go live."}
      />
      <Tabs<Tab>
        value={tab}
        onChange={(t) => { setParams({ tab: t }); setPage(1); }}
        items={TABS.map((t) => ({ key: t.key, label: t.label, count: counts[t.key], hot: t.hot }))}
      />
      <div className="toolbar" style={{ marginTop: 14 }}>
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search name, licence number or city" width={320} />
        {!bloodBanks && <select className="select" style={{ width: 200 }} value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} aria-label="Type">
          <option value="">All types</option>
          <option value="ambulance">Ambulance services</option>
          <option value="hospital">Hospitals</option>
        </select>}
      </div>

      {load.loading && !load.data ? <div className="card"><SkeletonRows rows={5} cols={5} /></div>
        : load.error ? <div className="card"><Empty icon="alert" title="Couldn't load applications" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} /></div>
        : items.length === 0 ? <div className="card"><Empty icon="shieldcheck" title={dq ? "No matches" : "Nothing here"} hint={dq ? "Try another search." : tab === "new" ? "New applications appear here the moment they are submitted." : undefined} /></div>
        : (
          <div className="card card-flush">
            <div className="table-wrap"><table>
              <thead><tr>
                <th>Organization</th><th>City</th><th>Licence</th><th>Status</th>
                <th>{working ? "Waiting" : "Decided"}</th><th>Reviewer</th>
              </tr></thead>
              <tbody>{items.map((x) => {
                const badge = (x.status === "approved" && standingBadge(x.standing, x.organizationStatus)) || STATUS_BADGE[x.status] || { label: x.status, cls: "badge-muted" };
                const waited = daysSince(x.waitingSince);
                return (
                  <tr key={x.id} className="clickable" onClick={() => navigate(`${bloodBanks ? "/blood-banks/applications" : "/organization-applications"}/${x.id}`)}>
                    <td>
                      <div className="row" style={{ gap: 8 }}>
                        <strong>{x.name}</strong>
                        {x.flags.length > 0 && <span title={x.flags.map((f) => FLAG_LABEL[f] || f).join(", ")} style={{ color: "var(--crimson)", display: "inline-flex" }}><Icon name="alert" size={15} /></span>}
                        {x.resubmittedAt && x.status === "submitted" && <span className="badge badge-teal">Corrected</span>}
                      </div>
                      <div className="muted" style={{ fontSize: 12.5 }}>{[bloodBanks ? "" : ORG_TYPE_LABEL[x.type || ""], x.legalName !== x.name ? x.legalName : ""].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td>{x.city}</td>
                    <td><span className="num">{x.licenceNumber}</span><div className="faint" style={{ fontSize: 12 }}>Expires {fmtDate(x.licenceExpiry)}</div></td>
                    <td>
                      <span className={`badge ${badge.cls}`}>{badge.label}</span>
                      {x.status === "in_review" && x.approvalProposedBy && <div className="faint" style={{ fontSize: 12, marginTop: 3 }}>Proposed by {x.approvalProposedBy}</div>}
                      {x.status === "in_review" && x.sentBack && !x.approvalProposedBy && <div style={{ fontSize: 12, marginTop: 3, color: "var(--crimson)" }}>Sent back</div>}
                      {x.video?.status === "scheduled" && x.video.scheduledAt && <div className="faint" style={{ fontSize: 12, marginTop: 3 }}>Call {fmtDate(x.video.scheduledAt, true)}</div>}
                    </td>
                    <td style={working && waited >= 3 ? { color: "var(--crimson)", fontWeight: 600 } : undefined}>
                      {working ? timeAgo(x.waitingSince) : fmtDate(x.decidedAt)}
                    </td>
                    <td className="muted">{x.reviewer || "Unassigned"}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
            {totalPages > 1 && <div style={{ padding: 12 }}><Pager page={page} totalPages={totalPages} total={load.data?.total} onPage={setPage} /></div>}
          </div>
        )}
    </div>
  );
}
