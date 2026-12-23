import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import LifecycleRequestsPanel from "../components/LifecycleRequestsPanel";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import StatusBadge from "../components/StatusBadge";
import ExportButton from "../ui/ExportButton";
import Icon from "../ui/Icon";
import { Empty, PageHeader, Pager, Segmented, SkeletonRows, useLoad } from "../ui/kit";
import { timeAgo } from "../ui/format";

type Req = {
  _id: string; requestedBloodType: string; status: string; seekerName: string; createdAt?: string;
  seekerLocation?: { city?: string }; donorId?: { fullName: string; bloodType: string } | null;
};
type Tab = "live" | "critical" | "fulfilled_today" | "expired";
const TABS: { key: Tab; label: string; hint: string }[] = [
  { key: "live", label: "Live", hint: "Pending or accepted — still waiting for a donation." },
  { key: "critical", label: "Critical", hint: "Urgent requests that need attention first." },
  { key: "fulfilled_today", label: "Fulfilled today", hint: "Completed since midnight." },
  { key: "expired", label: "Expired", hint: "Requests that got no answer in time. They are kept in history." },
];

// Two engines run side by side during Phase 1: the current requests (unchanged) and
// the new Request Lifecycle cards (read-only monitoring, Step 9).
type Engine = "legacy" | "v2";

export default function BloodRequests() {
  const [params, setParams] = useSearchParams();
  const engine: Engine = params.get("engine") === "v2" ? "v2" : "legacy";
  const setEngine = (e: Engine) => setParams(e === "v2" ? { engine: "v2" } : {}, { replace: true });
  const engineSwitch = (
    <Segmented<Engine> value={engine} onChange={setEngine} items={[{ key: "legacy", label: "Current requests" }, { key: "v2", label: "New lifecycle" }]} />
  );
  if (engine === "v2") {
    return (
      <div>
        <PageHeader title="Blood requests" subtitle="New request lifecycle: every card with its exact status, stage and deadline (read-only)." actions={engineSwitch} />
        <LifecycleRequestsPanel />
      </div>
    );
  }
  return <LegacyBloodRequests engineSwitch={engineSwitch} />;
}

function LegacyBloodRequests({ engineSwitch }: { engineSwitch: React.ReactNode }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("live");
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [tab]);
  const list = useLoad<{ requests: Req[]; pagination: { totalPages: number; total: number } }>(() => adminApi.listRequests({ status: tab, page, limit: 20 }).then((r) => r.data), [tab, page]);
  useLiveRefresh("requests", list.reload);
  const d = list.data;
  const hint = TABS.find((t) => t.key === tab)!.hint;

  return (
    <div>
      <PageHeader title="Blood requests" subtitle="Every request on the platform, updating live as donors respond."
        actions={<>{engineSwitch}<ExportButton<Req> filename={`requests-${tab}`} disabled={!d || d.pagination.total === 0}
          columns={[
            { header: "Request ID", get: (r) => r._id }, { header: "Blood group", get: (r) => r.requestedBloodType }, { header: "Seeker", get: (r) => r.seekerName },
            { header: "City", get: (r) => r.seekerLocation?.city }, { header: "Donor", get: (r) => r.donorId?.fullName }, { header: "Status", get: (r) => r.status }, { header: "Created", get: (r) => r.createdAt },
          ]}
          fetchPage={(p) => adminApi.listRequests({ status: tab, page: p, limit: 100 }).then((r) => ({ rows: r.data.requests as Req[], totalPages: r.data.pagination.totalPages }))} /></>} />

      <div className="toolbar">
        <Segmented<Tab> value={tab} onChange={setTab} items={TABS.map((t) => ({ key: t.key, label: t.label }))} />
        <span className="muted" style={{ fontSize: 13 }}>{hint}</span>
        <div className="spacer" />
        {d && <span className="muted num" style={{ fontSize: 13 }}>{d.pagination.total.toLocaleString()} request{d.pagination.total === 1 ? "" : "s"}</span>}
      </div>

      <div className="card card-flush">
        {list.loading && !d ? <SkeletonRows rows={8} cols={6} />
          : list.error ? <Empty icon="alert" title="Couldn't load requests" hint={list.error} action={<button className="btn btn-outline" onClick={list.reload}>Try again</button>} />
          : !d || d.requests.length === 0 ? <Empty icon="heart" title="No requests in this view" hint={tab === "live" ? "When someone posts a request it will appear here instantly." : "Try another tab."} />
          : (
            <>
              <div className="table-wrap"><table>
                <thead><tr><th>Request</th><th>Blood group</th><th>Seeker</th><th>City</th><th>Donor</th><th>Posted</th><th>Status</th><th /></tr></thead>
                <tbody>{d.requests.map((r) => (
                  <tr key={r._id} className="clickable" onClick={() => navigate(`/requests/${r._id}`)}>
                    <td><code>#{r._id.slice(-6).toUpperCase()}</code></td>
                    <td><span className="blood">{r.requestedBloodType}</span></td>
                    <td style={{ fontWeight: 600 }}>{r.seekerName}</td>
                    <td>{r.seekerLocation?.city || <span className="faint">—</span>}</td>
                    <td>{r.donorId?.fullName ? <span>{r.donorId.fullName} <span className="faint">· {r.donorId.bloodType}</span></span> : <span className="faint">Not matched yet</span>}</td>
                    <td className="faint" style={{ whiteSpace: "nowrap" }}>{r.createdAt ? timeAgo(r.createdAt) : "—"}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td style={{ textAlign: "right" }}><Icon name="chevright" size={15} style={{ color: "var(--text-faint)" }} /></td>
                  </tr>
                ))}</tbody>
              </table></div>
              <Pager page={page} totalPages={d.pagination.totalPages} total={d.pagination.total} onPage={setPage} />
            </>
          )}
      </div>
    </div>
  );
}
