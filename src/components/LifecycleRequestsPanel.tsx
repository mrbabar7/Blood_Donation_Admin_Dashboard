import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import Icon from "../ui/Icon";
import { Empty, Pager, Segmented, SkeletonRows, Stat, useLoad } from "../ui/kit";
import { timeAgo } from "../ui/format";

// New Request Lifecycle cards (engine v2), read-only. Exact status names, stage,
// the one deadline in Pakistan time and the Needs Attention filter come from the
// server (Phase 1 Step 9). Lists nothing while the new engine has never been used.

export type V2Row = {
  id: string; method: string | null; bloodGroup: string; status: string | null; statusName: string | null;
  stage: string | null; stageName: string | null; final: { status: string; name: string; at: string | null; by: string | null } | null;
  held: boolean; holdReasons: { key: string; name: string }[]; label: { key: string; name: string } | null;
  needsAttention: boolean; needsAttentionAt: string | null;
  deadline: { kind: string; at: string; pktTime: string; pktDate: string } | null; paused: { remainingMs: number } | null;
  seeker: { id: string; name: string }; donor: { id: string; name: string }; city: string; createdAt: string | null;
};
type Counters = { open: number; onHold: number; needsAttention: number; byStage: Record<string, number>; endedByStatus: Record<string, number>; endedWindowDays: number };

type Filter = "open" | "needs_attention" | "on_hold" | "ended" | "all";
const FILTERS: { key: Filter; label: string; hint: string }[] = [
  { key: "open", label: "Open", hint: "Every card that has not reached a final status." },
  { key: "needs_attention", label: "Needs Attention", hint: "Donation Started cards waiting for an Admin. Oldest first." },
  { key: "on_hold", label: "On Hold", hint: "Paused by Donor Busy or Unit Being Arranged." },
  { key: "ended", label: "Ended", hint: "Cards with a final status. Each keeps its exact status." },
  { key: "all", label: "All", hint: "Open and ended." },
];

export const v2Tone = (r: Pick<V2Row, "final" | "needsAttention" | "held">) =>
  r.needsAttention ? "badge-coral" : r.held ? "badge-amber" : r.final ? (r.final.status.startsWith("completed") ? "badge-teal" : "badge-muted") : "badge-teal";

export function V2StatusBadge({ row }: { row: V2Row }) {
  return (
    <span className={`badge ${v2Tone(row)}`}>
      {row.statusName}
      {row.held ? ` · On Hold (${row.holdReasons.map((h) => h.name).join(" + ")})` : ""}
    </span>
  );
}

export const pktDeadline = (r: V2Row) => (r.deadline ? `${r.deadline.pktDate} ${r.deadline.pktTime} PKT` : r.paused ? "Paused" : "—");

export default function LifecycleRequestsPanel() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>("open");
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [filter]);
  const list = useLoad<{ requests: V2Row[]; pagination: { totalPages: number; total: number } }>(
    () => adminApi.listV2Requests({ filter, page, limit: 20 }).then((r) => r.data), [filter, page]);
  const counters = useLoad<Counters>(() => adminApi.v2Counters().then((r) => r.data), []);
  useLiveRefresh("requests", () => { list.reload(); counters.reload(); });
  const d = list.data;
  const c = counters.data;
  const hint = FILTERS.find((f) => f.key === filter)!.hint;

  return (
    <>
      {c && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 12, marginBottom: 16 }}>
          <Stat label="Open cards" value={c.open} />
          <Stat label="Needs Attention" value={c.needsAttention} tone={c.needsAttention ? "hot" : undefined} />
          <Stat label="On Hold" value={c.onHold} tone={c.onHold ? "warn" : undefined} />
          <Stat label={`Ended (last ${c.endedWindowDays} days)`} value={Object.values(c.endedByStatus).reduce((a, b) => a + b, 0)} hint={Object.entries(c.endedByStatus).map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`).join(" · ") || undefined} />
        </div>
      )}

      <div className="toolbar">
        <Segmented<Filter> value={filter} onChange={setFilter} items={FILTERS.map((f) => ({ key: f.key, label: f.key === "needs_attention" && c?.needsAttention ? `${f.label} (${c.needsAttention})` : f.label }))} />
        <span className="muted" style={{ fontSize: 13 }}>{hint}</span>
        <div className="spacer" />
        {d && <span className="muted num" style={{ fontSize: 13 }}>{d.pagination.total.toLocaleString()} card{d.pagination.total === 1 ? "" : "s"}</span>}
      </div>

      <div className="card card-flush">
        {list.loading && !d ? <SkeletonRows rows={8} cols={7} />
          : list.error ? <Empty icon="alert" title="Couldn't load the new requests" hint={list.error} action={<button className="btn btn-outline" onClick={list.reload}>Try again</button>} />
          : !d || d.requests.length === 0 ? <Empty icon="heart" title="No cards in this view" hint="Cards of the new request lifecycle appear here once it is switched on." />
          : (
            <>
              <div className="table-wrap"><table>
                <thead><tr><th>Card</th><th>Method</th><th>Blood group</th><th>Seeker</th><th>Donor</th><th>Status</th><th>Deadline (PKT)</th><th>Posted</th><th /></tr></thead>
                <tbody>{d.requests.map((r) => (
                  <tr key={r.id} className="clickable" onClick={() => navigate(`/requests/v2/${r.id}`)}>
                    <td><code>#{r.id.slice(-6).toUpperCase()}</code></td>
                    <td style={{ textTransform: "capitalize" }}>{r.method}</td>
                    <td><span className="blood">{r.bloodGroup}</span></td>
                    <td style={{ fontWeight: 600 }}>{r.seeker.name || <span className="faint">—</span>}{r.city ? <span className="faint"> · {r.city}</span> : null}</td>
                    <td>{r.donor.name || <span className="faint">—</span>}</td>
                    <td><V2StatusBadge row={r} />{r.label ? <div className="faint" style={{ fontSize: 11.5, marginTop: 2 }}>{r.label.name}</div> : null}</td>
                    <td className="num" style={{ whiteSpace: "nowrap" }}>{pktDeadline(r)}</td>
                    <td className="faint" style={{ whiteSpace: "nowrap" }}>{r.createdAt ? timeAgo(r.createdAt) : "—"}</td>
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
