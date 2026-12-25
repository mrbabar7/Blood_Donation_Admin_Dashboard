import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import Icon from "../ui/Icon";
import ExportButton from "../ui/ExportButton";
import { Empty, Pager, Segmented, SkeletonRows, Stat, useLoad } from "../ui/kit";
import { timeAgo } from "../ui/format";

// Request cards, read-only. Exact status names, stage, the one deadline in Pakistan
// time and the filters come from the server. Requests made before the Request
// Lifecycle (engine "earlier") are listed under "Earlier" as history.

export type V2Row = {
  id: string; engine?: "v2" | "earlier"; method: string | null; bloodGroup: string; status: string | null; statusName: string | null;
  stage: string | null; stageName: string | null; final: { status: string; name: string; at: string | null; by: string | null } | null;
  held: boolean; holdReasons: { key: string; name: string }[]; label: { key: string; name: string } | null;
  needsAttention: boolean; needsAttentionAt: string | null;
  deadline: { kind: string; at: string; pktTime: string; pktDate: string } | null; paused: { remainingMs: number } | null;
  seeker: { id: string; name: string }; donor: { id: string; name: string }; city: string; createdAt: string | null;
};
type Counters = { open: number; onHold: number; needsAttention: number; byStage: Record<string, number>; endedByStatus: Record<string, number>; endedWindowDays: number };

type View = "open" | "needs_attention" | "on_hold" | "ended" | "earlier" | "all";
type Named = { key: string; name: string };
const METHODS: Named[] = [{ key: "simple", name: "Simple" }, { key: "streak", name: "Streak" }, { key: "appointment", name: "Appointment" }];
const FILTERS: { key: View; label: string; hint: string }[] = [
  { key: "open", label: "Open", hint: "Every card that has not reached a final status." },
  { key: "needs_attention", label: "Needs Attention", hint: "Donation Started cards waiting for an Admin. Oldest first." },
  { key: "on_hold", label: "On Hold", hint: "Paused by Donor Busy or Unit Being Arranged." },
  { key: "ended", label: "Ended", hint: "Cards with a final status. Each keeps its exact status." },
  { key: "all", label: "All", hint: "Open and ended." },
  { key: "earlier", label: "Earlier", hint: "Requests made before the current request flow. Kept as history." },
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

export const methodName = (r: Pick<V2Row, "engine" | "method">) => (r.engine === "earlier" ? "Earlier request" : r.method);

export const pktDeadline = (r: V2Row) => (r.deadline ? `${r.deadline.pktDate} ${r.deadline.pktTime} PKT` : r.paused ? "Paused" : "—");

export default function LifecycleRequestsPanel() {
  const navigate = useNavigate();
  const [view, setView] = useState<View>("open");
  const [status, setStatus] = useState(""); // one exact status, instead of the view
  const [method, setMethod] = useState("");
  const filter = status || view;
  const query = { filter, method: view === "earlier" && !status ? undefined : method || undefined };
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [filter, method]);
  const list = useLoad<{ requests: V2Row[]; filterNames?: { stages: Named[]; finals: Named[] }; pagination: { totalPages: number; total: number } }>(
    () => adminApi.listV2Requests({ ...query, page, limit: 20 }).then((r) => r.data), [filter, method, page]);
  const counters = useLoad<Counters>(() => adminApi.v2Counters().then((r) => r.data), []);
  useLiveRefresh("requests", () => { list.reload(); counters.reload(); });
  const d = list.data;
  const c = counters.data;
  const names = d?.filterNames;
  const nameOf = (key: string) => names?.finals.find((x) => x.key === key)?.name ?? key.replace(/_/g, " ");
  const hint = status ? "Only cards with this exact status." : FILTERS.find((f) => f.key === view)!.hint;

  return (
    <>
      {c && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 12, marginBottom: 16 }}>
          <Stat label="Open cards" value={c.open} />
          <Stat label="Needs Attention" value={c.needsAttention} tone={c.needsAttention ? "hot" : undefined} />
          <Stat label="On Hold" value={c.onHold} tone={c.onHold ? "warn" : undefined} />
          <Stat label={`Ended (last ${c.endedWindowDays} days)`} value={Object.values(c.endedByStatus).reduce((a, b) => a + b, 0)} hint={Object.entries(c.endedByStatus).map(([k, v]) => `${nameOf(k)} ${v}`).join(" · ") || undefined} />
        </div>
      )}

      <div className="toolbar">
        <Segmented<View> value={view} onChange={(v) => { setView(v); setStatus(""); }} items={FILTERS.map((f) => ({ key: f.key, label: f.key === "needs_attention" && c?.needsAttention ? `${f.label} (${c.needsAttention})` : f.label }))} />
        <select className="select" style={{ width: 220 }} aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          {names ? (
            <>
              <optgroup label="Open">{names.stages.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</optgroup>
              <optgroup label="Ended">{names.finals.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</optgroup>
            </>
          ) : null}
        </select>
        <select className="select" style={{ width: 150 }} aria-label="Method" value={method} disabled={view === "earlier" && !status} onChange={(e) => setMethod(e.target.value)}>
          <option value="">Any method</option>
          {METHODS.map((m) => <option key={m.key} value={m.key}>{m.name}</option>)}
        </select>
        <span className="muted" style={{ fontSize: 13 }}>{hint}</span>
        <div className="spacer" />
        {d && <span className="muted num" style={{ fontSize: 13 }}>{d.pagination.total.toLocaleString()} card{d.pagination.total === 1 ? "" : "s"}</span>}
        <ExportButton<V2Row> filename={`requests-${filter}`} disabled={!d || d.pagination.total === 0}
          columns={[
            { header: "Card ID", get: (r) => r.id }, { header: "Method", get: (r) => methodName(r) }, { header: "Blood group", get: (r) => r.bloodGroup }, { header: "Seeker", get: (r) => r.seeker.name },
            { header: "City", get: (r) => r.city }, { header: "Donor", get: (r) => r.donor.name }, { header: "Status", get: (r) => r.statusName }, { header: "Deadline (PKT)", get: (r) => pktDeadline(r) }, { header: "Created", get: (r) => r.createdAt },
          ]}
          fetchPage={(p) => adminApi.listV2Requests({ ...query, page: p, limit: 100 }).then((r) => ({ rows: r.data.requests as V2Row[], totalPages: r.data.pagination.totalPages }))} />
      </div>

      <div className="card card-flush">
        {list.loading && !d ? <SkeletonRows rows={8} cols={7} />
          : list.error ? <Empty icon="alert" title="Couldn't load requests" hint={list.error} action={<button className="btn btn-outline" onClick={list.reload}>Try again</button>} />
          : !d || d.requests.length === 0 ? <Empty icon="heart" title="No cards in this view" hint={filter === "open" && !method ? "When someone sends a request it appears here instantly." : "Try another view."} />
          : (
            <>
              <div className="table-wrap"><table>
                <thead><tr><th>Card</th><th>Method</th><th>Blood group</th><th>Seeker</th><th>Donor</th><th>Status</th><th>Deadline (PKT)</th><th>Posted</th><th /></tr></thead>
                <tbody>{d.requests.map((r) => (
                  <tr key={r.id} className="clickable" onClick={() => navigate(`/requests/${r.id}`)}>
                    <td><code>#{r.id.slice(-6).toUpperCase()}</code></td>
                    <td style={{ textTransform: "capitalize" }}>{methodName(r)}</td>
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
