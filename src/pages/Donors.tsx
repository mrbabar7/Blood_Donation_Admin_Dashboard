import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import StatusBadge from "../components/StatusBadge";
import ExportButton from "../ui/ExportButton";
import { Avatar, Empty, PageHeader, Pager, SearchInput, Segmented, SkeletonRows, useDebounced, useLoad } from "../ui/kit";

type Donor = {
  _id: string; fullName: string; bloodType: string; district: string;
  livesSaved: number; isSuspended: boolean; isFlagged: boolean; isAvailable: boolean;
};
type Filter = "all" | "flagged" | "pending";
const statusLabel = (d: Donor) => (d.isSuspended ? "suspended" : d.isFlagged ? "flagged" : "verified");

export default function Donors() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 350);
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [status, dq]);

  const params = (p: number, limit: number) => ({ status: status === "all" ? undefined : status, search: dq || undefined, page: p, limit });
  const list = useLoad<{ donors: Donor[]; pagination: { totalPages: number; total: number } }>(() => adminApi.listDonors(params(page, 20)).then((r) => r.data), [status, dq, page]);
  useLiveRefresh("donors", list.reload, { ops: ["created"] });
  const d = list.data;

  return (
    <div>
      <PageHeader title="Donors" subtitle="Everyone registered to give blood. Open a donor to see their history, flag or suspend them."
        actions={<ExportButton<Donor> filename="donors" disabled={!d || d.pagination.total === 0}
          columns={[
            { header: "Donor ID", get: (x) => x._id }, { header: "Name", get: (x) => x.fullName }, { header: "Blood group", get: (x) => x.bloodType },
            { header: "City / district", get: (x) => x.district }, { header: "Donations", get: (x) => x.livesSaved }, { header: "Available", get: (x) => (x.isAvailable ? "yes" : "no") }, { header: "Status", get: (x) => statusLabel(x) },
          ]}
          fetchPage={(p) => adminApi.listDonors(params(p, 100)).then((r) => ({ rows: r.data.donors as Donor[], totalPages: r.data.pagination.totalPages }))} />} />

      <div className="toolbar">
        <Segmented<Filter> value={status} onChange={setStatus} items={[{ key: "all", label: "All" }, { key: "flagged", label: "Flagged" }, { key: "pending", label: "Pending" }]} />
        <SearchInput value={q} onChange={setQ} placeholder="Search name, phone or city" width={300} />
        <div className="spacer" />
        {d && <span className="muted num" style={{ fontSize: 13 }}>{d.pagination.total.toLocaleString()} donor{d.pagination.total === 1 ? "" : "s"}</span>}
      </div>

      <div className="card card-flush">
        {list.loading && !d ? <SkeletonRows rows={8} cols={5} />
          : list.error ? <Empty icon="alert" title="Couldn't load donors" hint={list.error} action={<button className="btn btn-outline" onClick={list.reload}>Try again</button>} />
          : !d || d.donors.length === 0 ? <Empty icon="heart" title="No donors match this filter" hint="Try a different filter or search." />
          : (
            <>
              <div className="table-wrap"><table>
                <thead><tr><th>Donor</th><th>Blood group</th><th>City</th><th>Activity</th><th>Availability</th><th>Status</th></tr></thead>
                <tbody>{d.donors.map((x) => (
                  <tr key={x._id} className="clickable" onClick={() => navigate(`/donors/${x._id}`)}>
                    <td><div className="row" style={{ gap: 11 }}><Avatar name={x.fullName} size={36} /><div><div style={{ fontWeight: 600 }}>{x.fullName}</div><div className="faint" style={{ fontSize: 11.5 }}>ID #{x._id.slice(-6).toUpperCase()}</div></div></div></td>
                    <td><span className="blood">{x.bloodType}</span></td>
                    <td>{x.district}</td>
                    <td className="num">{x.livesSaved} donation{x.livesSaved === 1 ? "" : "s"}</td>
                    <td>{x.isAvailable ? <span className="status-dot" style={{ color: "var(--success)" }}>Available</span> : <span className="status-dot faint">Unavailable</span>}</td>
                    <td><StatusBadge status={statusLabel(x)} /></td>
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
