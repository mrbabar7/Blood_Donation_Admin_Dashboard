import React, { useEffect, useState } from "react";
import { adminApi } from "../api/admin";
import { Empty, Pager, SkeletonRows, useLoad } from "../ui/kit";
import { Drawer, useToast } from "../ui/overlays";
import Icon from "../ui/Icon";
import { errMsg, fmtDate, timeAgo } from "../ui/format";

// Reports from conversations between people and verified blood banks, ambulance services
// and hospitals. Only the reported part and the messages right around it can be opened,
// photos are never shown, and opening a report is written to the audit log.
export const REPORT_REASON: Record<string, string> = {
  harassment: "Harassment", spam: "Spam", scam: "Scam or money request", inappropriate: "Inappropriate", privacy: "Shares private details", other: "Something else",
};
const KIND: Record<string, string> = { bloodbank_reservation: "Blood reservation", ambulance_trip: "Ambulance trip", hospital_request: "Hospital request" };
const SIDE: Record<string, string> = { user: "the person", org: "organization staff" };

/** What an edited message said before, oldest first. */
export function EditHistory({ edits, editedAt }: { edits?: { text: string; at: string }[]; editedAt?: string | null }) {
  if (!edits?.length) return null;
  return (
    <details style={{ fontSize: 12, marginTop: 4 }}>
      <summary style={{ cursor: "pointer" }}>Edited{editedAt ? ` ${fmtDate(editedAt, true)}` : ""} · {edits.length === 1 ? "1 earlier version" : `${edits.length} earlier versions`}</summary>
      {edits.map((e, i) => <div key={i} style={{ marginTop: 4, whiteSpace: "pre-wrap", wordBreak: "break-word" }}><span className="faint">Until {fmtDate(e.at, true)}: </span>{e.text}</div>)}
    </details>
  );
}

export default function ServiceChatReports({ onChanged }: { onChanged?: () => void }) {
  const [status, setStatus] = useState("open");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => setPage(1), [status]);
  const list = useLoad<any>(() => adminApi.serviceChatReports({ status, page }).then((r) => r.data), [status, page]);
  const d = list.data;
  const totalPages = d ? Math.max(1, Math.ceil(d.total / d.limit)) : 1;
  return (
    <div>
      <div className="toolbar">
        <select className="select" style={{ width: 170 }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="open">Waiting for review</option><option value="actioned">Action taken</option><option value="dismissed">Dismissed</option><option value="all">All</option>
        </select>
        <div className="spacer" />
        <span className="faint" style={{ fontSize: 12 }}>Only the reported part is shown. Photos stay private.</span>
      </div>
      <div className="card card-flush">
        {list.loading && !d ? <SkeletonRows rows={4} cols={3} />
          : list.error ? <Empty icon="alert" title="Couldn't load reports" hint={list.error} action={<button className="btn btn-outline" onClick={list.reload}>Try again</button>} />
          : !d || d.items.length === 0 ? <Empty icon="shieldcheck" title="No reports" hint="When someone reports a message from a blood bank, ambulance service or hospital conversation, it shows up here." />
          : (
            <>
              {d.items.map((r: any, i: number) => (
                <div key={r.id} className="row" style={{ padding: "14px 18px", gap: 14, alignItems: "flex-start", borderBottom: i < d.items.length - 1 ? "1px solid var(--border)" : "none" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                      <strong>{r.organization?.name || "Organization"}</strong>
                      <span className="faint">{[KIND[r.kind] || "Conversation", r.branchName].filter(Boolean).join(" · ")}</span>
                      <span className={`badge ${r.reason === "scam" || r.reason === "harassment" ? "badge-coral" : "badge-amber"}`} style={{ textTransform: "none" }}>{REPORT_REASON[r.reason] || r.reason}</span>
                      {r.status !== "open" && <span className="badge badge-muted" style={{ textTransform: "none" }}>{r.resolution}</span>}
                    </div>
                    {r.snapshot ? (
                      <div style={{ margin: "8px 0", padding: "9px 12px", background: "var(--surface-alt)", borderRadius: 10, borderLeft: "3px solid var(--crimson)", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{r.snapshot}</div>
                    ) : null}
                    <div className="faint" style={{ fontSize: 12 }}>
                      Reported by {SIDE[r.reporterSide] || "a user"} · {timeAgo(r.createdAt)}{r.note ? ` · “${r.note}”` : ""}
                    </div>
                  </div>
                  <button className="btn btn-outline btn-sm" onClick={() => setOpenId(r.id)}><Icon name="eye" size={14} />Review</button>
                </div>
              ))}
              <Pager page={d.page} totalPages={totalPages} total={d.total} onPage={setPage} />
            </>
          )}
      </div>
      <ReportDrawer id={openId} onClose={() => setOpenId(null)} onDone={() => { setOpenId(null); list.reload(); onChanged?.(); }} />
    </div>
  );
}

function ReportDrawer({ id, onClose, onDone }: { id: string | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState("");
  const [action, setAction] = useState("dismiss");
  const [hours, setHours] = useState(24);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setData(null); setError(""); setAction("dismiss"); setHours(24); setNote("");
    if (!id) return;
    adminApi.serviceChatReport(id).then((r) => setData(r.data)).catch((e) => setError(errMsg(e)));
  }, [id]);
  const rep = data?.report;
  const canMute = !!data?.reportedUser;
  const submit = async () => {
    if (!id) return;
    setBusy(true);
    try {
      await adminApi.resolveServiceChatReport(id, { action, hours, note });
      toast.success(action === "dismiss" ? "Report dismissed" : "Done");
      onDone();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const OPTIONS = [
    { k: "dismiss", t: "No violation", d: "Dismiss the report. Nothing changes for anyone." },
    { k: "mute", t: "Pause their messages", d: "The reported person can't send chat messages for a while.", needsPerson: true },
    { k: "close", t: "Close the conversation", d: "Nobody can write in it any more. The request itself is not affected." },
    { k: "mute_and_close", t: "Pause and close", d: "Both of the above.", needsPerson: true },
  ];
  return (
    <Drawer open={!!id} onClose={onClose} title="Service chat report" subtitle={data ? `${data.conversation?.organization?.name || ""} · ${KIND[data.conversation?.kind] || ""}` : undefined}>
      {error ? <Empty icon="alert" title="Couldn't open the report" hint={error} />
        : !data ? <SkeletonRows rows={4} cols={1} />
        : (
          <div>
            <div className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              <span className="badge badge-coral" style={{ textTransform: "none" }}>{REPORT_REASON[rep.reason] || rep.reason}</span>
              <span className="faint">Reported by {SIDE[rep.reporterSide] || "a user"} on {fmtDate(rep.createdAt)}</span>
            </div>
            {rep.note ? <p style={{ margin: "0 0 12px" }}>“{rep.note}”</p> : null}
            {data.reportedUser ? (
              <p className="faint" style={{ margin: "0 0 12px" }}>
                Reported person: <strong>{data.reportedUser.name}</strong>
                {data.reportedUser.mutedUntil && new Date(data.reportedUser.mutedUntil) > new Date() ? ` · messages paused until ${fmtDate(data.reportedUser.mutedUntil)}` : ""}
              </p>
            ) : null}
            {data.conversation?.closedByPlatform ? <p className="badge badge-muted" style={{ textTransform: "none" }}>Conversation already closed</p> : null}
            <div style={{ display: "grid", gap: 8, margin: "12px 0" }}>
              {data.messages.map((m: any) => (
                <div key={m.id} style={{ padding: "8px 12px", borderRadius: 10, background: m.reported ? "var(--coral-soft, #fdecea)" : "var(--surface-alt)", borderLeft: m.reported ? "3px solid var(--crimson)" : "3px solid transparent" }}>
                  <div className="faint" style={{ fontSize: 12 }}>{m.senderName || (m.side === "org" ? "Staff" : "Person")}{m.side === "org" && m.branchName ? ` · ${m.branchName}` : ""} · {fmtDate(m.createdAt)}</div>
                  <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                    {m.deletedBySender ? <div><span className="badge badge-muted" style={{ textTransform: "none" }}>Deleted by sender</span></div> : null}
                    {m.deletedBySender ? m.originalText || <em className="faint">No text</em> : m.type === "image" ? <em className="faint">Photo (not shown)</em> : m.type === "location" ? <em className="faint">Shared a location</em> : m.text}
                    {m.type === "image" && m.text && !m.deletedBySender ? <div>{m.text}</div> : null}
                    <EditHistory edits={m.edits} editedAt={m.editedAt} />
                  </div>
                </div>
              ))}
            </div>
            {rep.status === "open" ? (
              <div>
                <div style={{ display: "grid", gap: 8 }}>
                  {OPTIONS.filter((o) => !o.needsPerson || canMute).map((o) => (
                    <label key={o.k} className="row" style={{ gap: 10, alignItems: "flex-start", cursor: "pointer" }}>
                      <input type="radio" name="svc-action" checked={action === o.k} onChange={() => setAction(o.k)} style={{ marginTop: 4, accentColor: "var(--crimson)" }} />
                      <span><strong>{o.t}</strong><br /><span className="faint">{o.d}</span></span>
                    </label>
                  ))}
                </div>
                {(action === "mute" || action === "mute_and_close") && (
                  <label style={{ display: "block", marginTop: 10 }}>
                    <span className="faint">For how long</span>
                    <select className="select" value={hours} onChange={(e) => setHours(Number(e.target.value))} style={{ display: "block", marginTop: 4 }} aria-label="Pause length">
                      <option value={24}>24 hours</option><option value={72}>3 days</option><option value={168}>7 days</option><option value={720}>30 days</option>
                    </select>
                  </label>
                )}
                <textarea className="input" rows={3} placeholder="Note for the audit log (optional)" value={note} onChange={(e) => setNote(e.target.value)} style={{ width: "100%", marginTop: 10 }} aria-label="Note" />
                <button className="btn btn-primary" style={{ marginTop: 10 }} disabled={busy} onClick={submit}>{action === "dismiss" ? "Dismiss report" : "Apply"}</button>
              </div>
            ) : (
              <p className="faint">Handled by {rep.reviewedBy} on {fmtDate(rep.reviewedAt)}: {rep.resolution}{rep.adminNote ? ` (“${rep.adminNote}”)` : ""}</p>
            )}
          </div>
        )}
    </Drawer>
  );
}
