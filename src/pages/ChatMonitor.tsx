import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { API_URL } from "../api/client";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useRealtime } from "../context/RealtimeContext";
import { Avatar, BloodTag, Empty, PageHeader, Pager, SearchInput, Skeleton, SkeletonRows, Stat, Switch, Tabs, useDebounced, useLoad } from "../ui/kit";
import { Drawer, Modal, useConfirm, useToast } from "../ui/overlays";
import Icon from "../ui/Icon";
import ServiceChatReports, { EditHistory } from "./ServiceChatReports";
import { clock, dayLabel, errMsg, fmtDate, timeAgo } from "../ui/format";

const REASON: Record<string, { label: string; cls: string }> = {
  phone_number: { label: "Phone number", cls: "badge-muted" }, external_link: { label: "External link", cls: "badge-amber" },
  social_contact: { label: "Social / WhatsApp", cls: "badge-amber" }, money_request: { label: "Money / payment", cls: "badge-coral" },
  abusive_language: { label: "Abusive language", cls: "badge-coral" }, personal_chat: { label: "Personal chat", cls: "badge-indigo" },
  custom_keyword: { label: "Your keyword", cls: "badge-indigo" }, manual_review: { label: "Flagged by staff", cls: "badge-muted" },
  reported_harassment: { label: "Reported: harassment", cls: "badge-coral" }, reported_scam: { label: "Reported: scam or money", cls: "badge-coral" },
  reported_spam: { label: "Reported: spam", cls: "badge-amber" }, reported_inappropriate: { label: "Reported: inappropriate", cls: "badge-amber" },
  reported_privacy: { label: "Reported: private details", cls: "badge-amber" }, reported_other: { label: "Reported: other", cls: "badge-muted" },
};
const SEV: Record<string, string> = { high: "badge-coral", medium: "badge-amber", low: "badge-muted" };
const imgSrc = (u?: string) => (u && u.startsWith("/") ? `${API_URL}${u}` : u);

/** A private donor and seeker chat photo, fetched with the admin's session (monitor_chats) and shown from memory. */
function PrivateChatPhoto({ messageId }: { messageId: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let url: string | null = null;
    let live = true;
    adminApi.chatImage(messageId).then((r) => { if (!live) return; url = URL.createObjectURL(r.data as Blob); setSrc(url); }).catch(() => live && setFailed(true));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [messageId]);
  if (failed) return <em className="faint">Photo unavailable</em>;
  if (!src) return <span className="faint">Loading photo…</span>;
  return <img src={src} alt="" style={{ maxWidth: "100%", borderRadius: 8, display: "block", marginBottom: 6 }} />;
}

type TabKey = "flags" | "chats" | "rules" | "services";

export default function ChatMonitor() {
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab");
  const tab: TabKey = raw === "chats" || raw === "rules" || raw === "services" ? raw : params.get("user") ? "chats" : "flags";
  const { subscribe } = useRealtime();
  const stats = useLoad<any>(() => adminApi.chatStats().then((r) => r.data.stats), []);
  useEffect(() => subscribe("chat:flag", () => stats.reload()), [subscribe]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = stats.data;

  return (
    <div>
      <PageHeader title="Chat monitor" subtitle="Make sure chat is used for emergencies only. Messages are scanned automatically; staff review what's flagged or reported. Opening any other conversation needs a written reason. Every conversation opened is recorded in the audit log." />
      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", marginBottom: 14 }}>
        <Stat label="Messages today" value={s ? s.messagesToday.toLocaleString() : "—"} />
        <Stat label="Flagged today" value={s ? s.flagsToday : "—"} tone={s && s.flagsToday > 0 ? "warn" : undefined} />
        <Stat label="Waiting for review" value={s ? s.openFlags : "—"} tone={s && s.openFlags > 0 ? "hot" : undefined} />
        <Stat label="Chat-restricted users" value={s ? s.mutedNow : "—"} />
      </div>
      <Tabs<TabKey> value={tab} onChange={(t) => { const n = new URLSearchParams(); n.set("tab", t); setParams(n, { replace: true }); }}
        items={[{ key: "flags", label: "Flagged messages", icon: "alert", count: s?.openFlags, hot: true }, { key: "chats", label: "All conversations", icon: "chat" }, { key: "services", label: "Provider chat reports", icon: "shield" }, { key: "rules", label: "Auto-moderation rules", icon: "settings" }]} />
      {tab === "flags" && <FlagsTab onChanged={stats.reload} />}
      {tab === "chats" && <ChatsTab />}
      {tab === "services" && <ServiceChatReports />}
      {tab === "rules" && <RulesTab topFlagged={s?.topFlagged} byReason={s?.byReason} />}
    </div>
  );
}

/* ------------------------------ Flagged queue ------------------------------ */
function FlagsTab({ onChanged }: { onChanged: () => void }) {
  const { subscribe } = useRealtime();
  const toast = useToast();
  const [status, setStatus] = useState("open");
  const [severity, setSeverity] = useState("");
  const [reason, setReason] = useState("");
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<string[]>([]);
  const [acting, setActing] = useState<any | null>(null);
  const [openChat, setOpenChat] = useState<string | null>(null);
  useEffect(() => { setPage(1); setSel([]); }, [status, severity, reason]);
  const list = useLoad<any>(() => adminApi.listChatFlags({ status, severity: severity || undefined, reason: reason || undefined, page, limit: 15 }).then((r) => r.data), [status, severity, reason, page]);
  useEffect(() => subscribe("chat:flag", () => list.reload()), [subscribe]); // eslint-disable-line react-hooks/exhaustive-deps

  const d = list.data;
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const dismissSelected = async () => { try { await adminApi.bulkDismissFlags(sel); toast.success(`${sel.length} dismissed`); setSel([]); list.reload(); onChanged(); } catch (e) { toast.error(errMsg(e)); } };

  return (
    <div>
      <div className="toolbar">
        <select className="select" style={{ width: 150 }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="open">Waiting for review</option><option value="actioned">Action taken</option><option value="dismissed">Dismissed</option><option value="all">All</option></select>
        <select className="select" style={{ width: 140 }} value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Severity"><option value="">Any severity</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>
        <select className="select" style={{ width: 190 }} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason"><option value="">Any reason</option>{Object.entries(REASON).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        <div className="spacer" />
        {sel.length > 0 && <button className="btn btn-outline" onClick={dismissSelected}><Icon name="check" size={15} />Dismiss {sel.length} selected</button>}
      </div>
      <div className="card card-flush">
        {list.loading && !d ? <SkeletonRows rows={5} cols={3} /> : list.error ? <Empty icon="alert" title="Couldn't load flagged messages" hint={list.error} action={<button className="btn btn-outline" onClick={list.reload}>Try again</button>} />
          : !d || d.flags.length === 0 ? <Empty icon="shieldcheck" title="Nothing to review" hint="Messages that look like personal chat, contact sharing, payment requests or abuse show up here automatically." />
          : (
            <>
              {d.flags.map((f: any, i: number) => (
                <div key={f._id} className="row" style={{ padding: "14px 18px", gap: 14, alignItems: "flex-start", borderBottom: i < d.flags.length - 1 ? "1px solid var(--border)" : "none" }}>
                  {f.status === "open" && <input type="checkbox" aria-label="Select" checked={sel.includes(f._id)} onChange={() => toggle(f._id)} style={{ marginTop: 6, accentColor: "var(--crimson)" }} />}
                  <Avatar name={f.sender?.name} src={f.sender?.profilePicture} size={36} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                      <strong>{f.sender?.name || "Unknown"}</strong><span className="faint">to {f.receiver?.name || "…"}</span>
                      <span className={`badge ${SEV[f.severity]}`}>{f.severity}</span>
                      {f.reasons.map((r: string) => <span key={r} className={`badge ${REASON[r]?.cls || "badge-muted"}`} style={{ textTransform: "none" }}>{REASON[r]?.label || r}</span>)}
                      {f.sender?.chatMutedUntil && new Date(f.sender.chatMutedUntil) > new Date() && <span className="badge badge-muted"><Icon name="ban" size={11} />chat restricted</span>}
                    </div>
                    <div style={{ margin: "8px 0", padding: "9px 12px", background: "var(--surface-alt)", borderRadius: 10, borderLeft: "3px solid var(--crimson)", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{f.text || <em className="faint">(message removed)</em>}</div>
                    <div className="faint" style={{ fontSize: 12 }}>{timeAgo(f.createdAt)} · {f.source === "auto" ? "caught automatically" : f.source === "user_report" ? "reported by the receiver" : "flagged by staff"}{f.status !== "open" && ` · ${f.resolution} by ${f.reviewedBy}`}{f.sender?.chatWarnings ? ` · ${f.sender.chatWarnings} prior warning(s)` : ""}</div>
                  </div>
                  <div className="row" style={{ gap: 6, flex: "none" }}>
                    <button className="btn btn-outline btn-sm" onClick={() => setOpenChat(String(f.requestId))}><Icon name="eye" size={14} />Context</button>
                    {f.status === "open" && <button className="btn btn-primary btn-sm" onClick={() => setActing(f)}>Take action</button>}
                  </div>
                </div>
              ))}
              <Pager page={d.pagination.currentPage} totalPages={d.pagination.totalPages} total={d.pagination.total} onPage={setPage} />
            </>
          )}
      </div>
      <ActionModal flag={acting} onClose={() => setActing(null)} onDone={() => { setActing(null); list.reload(); onChanged(); }} />
      <ThreadDrawer requestId={openChat} onClose={() => setOpenChat(null)} onChanged={() => { list.reload(); onChanged(); }} />
    </div>
  );
}

function ActionModal({ flag, onClose, onDone }: { flag: any | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const { confirm } = useConfirm();
  const [action, setAction] = useState("warn");
  const [hours, setHours] = useState(24);
  const [note, setNote] = useState("");
  const [removeMessage, setRemoveMessage] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (flag) { setAction(flag.severity === "high" ? "mute" : "warn"); setHours(24); setNote(""); setRemoveMessage(flag.severity === "high"); } }, [flag]);

  const submit = async () => {
    if (action === "ban" && !(await confirm({ title: `Ban ${flag.sender?.name}?`, message: "They're signed out everywhere and can't log in again until you lift the ban in Users.", confirmLabel: "Ban account", danger: true }))) return;
    setBusy(true);
    try { await adminApi.resolveChatFlag(flag._id, { action, hours, note, removeMessage: action === "dismiss" ? false : removeMessage }); toast.success("Done"); onDone(); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const OPTIONS = [
    { k: "dismiss", t: "No violation", d: "Dismiss — this was a legitimate emergency message." },
    { k: "warn", t: "Warn the user", d: "Sends a notification reminding them chat is for emergencies." },
    { k: "mute", t: "Restrict chat", d: "Blocks them from sending chat messages for a period." },
    { k: "ban", t: "Ban account", d: "For serious abuse, scams or harassment." },
  ];
  return (
    <Modal open={!!flag} title="Review flagged message" onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className={`btn ${action === "ban" ? "btn-danger-solid" : "btn-primary"}`} disabled={busy} onClick={submit}>{busy ? "Working…" : "Apply"}</button></>}>
      {flag && (
        <div style={{ display: "grid", gap: 12 }}>
          <div style={{ padding: "9px 12px", background: "var(--surface-alt)", borderRadius: 10, borderLeft: "3px solid var(--crimson)", whiteSpace: "pre-wrap" }}>{flag.text}</div>
          {OPTIONS.map((o) => (
            <label key={o.k} className="row" style={{ gap: 12, padding: "10px 12px", border: `1px solid ${action === o.k ? "var(--crimson)" : "var(--border)"}`, borderRadius: 10, cursor: "pointer", alignItems: "flex-start" }}>
              <input type="radio" name="act" checked={action === o.k} onChange={() => setAction(o.k)} style={{ marginTop: 4, accentColor: "var(--crimson)" }} />
              <div><div style={{ fontWeight: 600 }}>{o.t}</div><div className="muted" style={{ fontSize: 13 }}>{o.d}</div></div>
            </label>
          ))}
          {action === "mute" && <div className="field"><label>Restrict for</label><select className="select" value={hours} onChange={(e) => setHours(Number(e.target.value))}><option value={1}>1 hour</option><option value={24}>24 hours</option><option value={72}>3 days</option><option value={168}>7 days</option><option value={720}>30 days</option></select></div>}
          {action !== "dismiss" && <label className="row" style={{ gap: 10 }}><Switch checked={removeMessage} onChange={setRemoveMessage} label="Remove message" /><span>Also remove the message from the conversation</span></label>}
          {action !== "dismiss" && <div className="field"><label>{action === "warn" ? "Message to the user (optional)" : "Reason (kept in the log)"}</label><textarea className="textarea" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></div>}
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------ Conversations ------------------------------ */
function ChatsTab() {
  const [params, setParams] = useSearchParams();
  const userFilter = params.get("user") || "";
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 300);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [openChat, setOpenChat] = useState<string | null>(null);
  useEffect(() => { setPage(1); }, [dq, flaggedOnly, userFilter]);
  const list = useLoad<any>(() => adminApi.listChats({ q: dq || undefined, flagged: flaggedOnly || undefined, user: userFilter || undefined, page, limit: 20 }).then((r) => r.data), [dq, flaggedOnly, userFilter, page]);
  const d = list.data;
  return (
    <div>
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Search by name, email or phone" width={300} />
        <label className="row" style={{ gap: 8 }}><Switch checked={flaggedOnly} onChange={setFlaggedOnly} label="Flagged only" /><span>Only conversations with open flags</span></label>
        {userFilter && <button className="btn btn-outline btn-sm" onClick={() => { const n = new URLSearchParams(params); n.delete("user"); setParams(n, { replace: true }); }}><Icon name="x" size={14} />Clear user filter</button>}
      </div>
      <div className="card card-flush">
        {list.loading && !d ? <SkeletonRows rows={6} cols={4} /> : list.error ? <Empty icon="alert" title="Couldn't load conversations" hint={list.error} action={<button className="btn btn-outline" onClick={list.reload}>Try again</button>} />
          : !d || d.conversations.length === 0 ? <Empty icon="chat" title="No conversations found" hint="Chats start when a donor accepts a blood request." />
          : (
            <>
              <div className="table-wrap"><table>
                <thead><tr><th>Between</th><th>Messages</th><th>Request</th><th>Flags</th><th>Last active</th></tr></thead>
                <tbody>{d.conversations.map((c: any) => (
                  <tr key={String(c.requestId)} className="clickable" onClick={() => setOpenChat(String(c.requestId))}>
                    <td><div className="row" style={{ gap: 8 }}>{c.participants.map((p: any) => <span key={p._id} className="row" style={{ gap: 6 }}><Avatar name={p.name} src={p.profilePicture} size={28} /><span style={{ fontWeight: 600 }}>{p.name}</span></span>)}</div></td>
                    <td className="num">{c.messageCount}</td>
                    <td><span className="row" style={{ gap: 6 }}><BloodTag type={c.bloodType} />{c.requestStatus && <span className="badge badge-muted">{c.requestStatus}</span>}</span></td>
                    <td>{c.openFlags > 0 ? <span className="badge badge-coral">{c.openFlags} to review</span> : <span className="faint">—</span>}</td>
                    <td className="muted">{timeAgo(c.lastAt)}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              <Pager page={d.pagination.currentPage} totalPages={d.pagination.totalPages} total={d.pagination.total} onPage={setPage} />
            </>
          )}
      </div>
      <ThreadDrawer requestId={openChat} onClose={() => setOpenChat(null)} onChanged={list.reload} />
    </div>
  );
}

/* ------------------------------ Conversation drawer ------------------------------ */
/** Nothing here is flagged or reported, so the private chat opens only with a reason for the audit log. */
function ReasonForm({ busy, onSubmit }: { busy: boolean; onSubmit: (reason: string) => void }) {
  const [text, setText] = useState("");
  const ready = text.trim().length >= 5;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ready) onSubmit(text.trim()); }} style={{ display: "grid", gap: 12 }}>
      <div><h3 style={{ margin: "0 0 4px" }}>This is a private chat</h3><div className="muted">Nothing in it is flagged or reported. Write why you need to open it. Your name and the reason go to the audit log.</div></div>
      <div className="field"><label htmlFor="chat-open-reason">Reason</label><textarea id="chat-open-reason" className="textarea" rows={3} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} placeholder="For example: support ticket about a missed donation" /></div>
      <div><button className="btn btn-primary" disabled={!ready || busy}>{busy ? "Opening…" : "Open conversation"}</button></div>
    </form>
  );
}
function ThreadDrawer({ requestId, onClose, onChanged }: { requestId: string | null; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const { confirm, prompt } = useConfirm();
  // The reason belongs to one conversation: another one asks again
  const [reason, setReason] = useState<{ id: string; text: string } | null>(null);
  const given = reason && reason.id === requestId ? reason.text : undefined;
  const detail = useLoad<any>(() => (requestId ? adminApi.getChat(requestId, given).then((r) => r.data).catch((e) => {
    if (e?.response?.data?.code === "REASON_REQUIRED") return { needsReason: requestId };
    throw e;
  }) : Promise.resolve(null)), [requestId, given]);
  const needsReason = !!requestId && detail.data?.needsReason === requestId;
  const d = detail.data?.needsReason ? null : detail.data;
  const flagged = useMemo(() => { const m = new Map<string, any>(); (d?.flags || []).forEach((f: any) => { if (f.status === "open") m.set(String(f.messageId), f); }); return m; }, [d]);
  const names = useMemo(() => { const m = new Map<string, string>(); (d?.users || []).forEach((u: any) => m.set(String(u._id), u.name)); return m; }, [d]);

  const remove = async (id: string) => {
    if (!(await confirm({ title: "Remove this message?", message: "It disappears for both people; a placeholder stays in the thread.", confirmLabel: "Remove", danger: true }))) return;
    try { await adminApi.deleteChatMessage(id); toast.success("Message removed"); detail.reload(); onChanged(); } catch (e) { toast.error(errMsg(e)); }
  };
  const flag = async (id: string) => { try { await adminApi.flagChatMessage(id); toast.success("Added to the review queue"); detail.reload(); onChanged(); } catch (e) { toast.error(errMsg(e)); } };
  const mute = async (u: any) => {
    const reason = await prompt({ title: `Restrict chat for ${u.name}?`, message: "They can't send chat messages for 24 hours. The rest of the app keeps working.", confirmLabel: "Restrict for 24h", reasonLabel: "Reason" });
    if (reason) { try { await adminApi.muteChatUser(u._id, { hours: 24, reason }); toast.success("Chat restricted"); detail.reload(); onChanged(); } catch (e) { toast.error(errMsg(e)); } }
  };
  const unmute = async (u: any) => { try { await adminApi.unmuteChatUser(u._id); toast.success("Chat access restored"); detail.reload(); } catch (e) { toast.error(errMsg(e)); } };
  const warn = async (u: any) => {
    const msg = await prompt({ title: `Warn ${u.name}`, message: "They get a notification. Leave the default wording, or write your own.", confirmLabel: "Send warning", reasonLabel: "Message", reasonPlaceholder: "Please use chat only for the blood request." });
    if (msg) { try { await adminApi.warnChatUser(u._id, msg); toast.success("Warning sent"); detail.reload(); } catch (e) { toast.error(errMsg(e)); } }
  };

  if (!requestId) return null;
  const days: { day: string; items: any[] }[] = [];
  (d?.messages || []).forEach((m: any) => { const day = dayLabel(m.createdAt); const last = days[days.length - 1]; if (last && last.day === day) last.items.push(m); else days.push({ day, items: [m] }); });
  const firstUser = d?.users?.[0]?._id;

  return (
    <Drawer open title={d ? d.users.map((u: any) => u.name).join("  ↔  ") : "Conversation"} subtitle={d?.request ? `Blood request · ${d.request.bloodType || ""} ${d.request.status || ""}` : "This view is recorded in the audit log"} onClose={onClose}>
      {detail.loading && !d ? <div style={{ display: "grid", gap: 12 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={36} w={i % 2 ? "55%" : "70%"} />)}</div> : needsReason ? <ReasonForm key={requestId} busy={detail.loading} onSubmit={(text) => setReason({ id: requestId, text })} />
        : !d ? <Empty icon="alert" title="Couldn't open this conversation" hint={detail.error} /> : (
        <>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
            {d.users.map((u: any) => {
              const muted = u.chatMutedUntil && new Date(u.chatMutedUntil) > new Date();
              return (
                <div key={u._id} style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12 }}>
                  <div className="row" style={{ gap: 8 }}><Avatar name={u.name} src={u.profilePicture} online={u.isOnline} size={32} /><div style={{ minWidth: 0 }}><div className="truncate" style={{ fontWeight: 600 }}>{u.name}</div><span className={`badge ${u.role === "donor" ? "badge-coral" : "badge-indigo"}`} style={{ fontSize: 11 }}>{u.role}</span></div></div>
                  {muted && <div className="badge badge-amber" style={{ marginTop: 8 }}>Chat restricted until {fmtDate(u.chatMutedUntil, true)}</div>}
                  {u.isBanned && <div className="badge badge-coral" style={{ marginTop: 8 }}>Banned</div>}
                  {/* A deleted account can't be warned, restricted or opened */}
                  {!u.deleted && <div className="row" style={{ gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                    <button className="btn btn-outline btn-sm" onClick={() => warn(u)}>Warn</button>
                    {muted ? <button className="btn btn-outline btn-sm" onClick={() => unmute(u)}>Restore chat</button> : <button className="btn btn-danger btn-sm" onClick={() => mute(u)}>Restrict</button>}
                    <Link to={`/users?open=${u._id}`} className="btn btn-ghost btn-sm">Profile</Link>
                  </div>}
                </div>
              );
            })}
          </div>
          <div style={{ background: "var(--surface-alt)", borderRadius: 14, padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
            {days.map((g) => (
              <React.Fragment key={g.day}>
                <div style={{ textAlign: "center", margin: "6px 0" }}><span className="badge badge-muted">{g.day}</span></div>
                {g.items.map((m: any) => {
                  const mine = String(m.senderId) === String(firstUser);
                  const f = flagged.get(String(m._id));
                  return (
                    <div key={m._id} style={{ alignSelf: mine ? "flex-start" : "flex-end", maxWidth: "86%" }}>
                      <div className="faint" style={{ fontSize: 11, marginBottom: 2, textAlign: mine ? "left" : "right" }}>{names.get(String(m.senderId))} · {clock(m.createdAt)}</div>
                      <div className={`bubble ${mine ? "in" : "out"}`} style={f ? { outline: "2px solid var(--amber)" } : undefined}>
                        {m.deletedForEveryone && <div style={{ marginBottom: 4 }}><span className="badge badge-muted" style={{ textTransform: "none", whiteSpace: "normal" }}>{m.removedByStaff ? "Removed by staff" : "Deleted by sender"}{m.deletedAt ? ` · ${fmtDate(m.deletedAt, true)}` : ""}</span></div>}
                        {m.image && typeof m.image !== "string" && String(m.image.url || "").startsWith("/chat/") ? <PrivateChatPhoto messageId={String(m._id)} /> : m.image && <img loading="lazy" decoding="async" src={imgSrc(typeof m.image === "string" ? m.image : m.image?.url)} alt="" style={{ maxWidth: "100%", borderRadius: 8, display: "block", marginBottom: m.text ? 6 : 0 }} />}
                        {m.location && <div><Icon name="pin" size={13} /> Shared a location</div>}
                        {m.text}
                        <EditHistory edits={m.edits} editedAt={m.editedAt} />
                      </div>
                      {f && <div style={{ fontSize: 11.5, marginTop: 3, textAlign: mine ? "left" : "right" }}>{f.reasons.map((r: string) => <span key={r} className="badge badge-amber" style={{ marginRight: 4, textTransform: "none" }}>{REASON[r]?.label || r}</span>)}</div>}
                      {!m.deletedForEveryone && (
                        <div className="row" style={{ gap: 2, justifyContent: mine ? "flex-start" : "flex-end" }}>
                          {!f && <button className="btn btn-ghost btn-sm" style={{ height: 24, padding: "0 6px", fontSize: 11.5 }} onClick={() => flag(m._id)}>Flag</button>}
                          <button className="btn btn-ghost btn-sm" style={{ height: 24, padding: "0 6px", fontSize: 11.5, color: "var(--crimson)" }} onClick={() => remove(m._id)}>Remove</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </>
      )}
    </Drawer>
  );
}

/* ------------------------------ Rules ------------------------------ */
function RulesTab({ topFlagged, byReason }: { topFlagged?: any[]; byReason?: any[] }) {
  const { hasPermission } = useAdminAuth();
  const toast = useToast();
  const load = useLoad<any>(() => adminApi.getChatRules().then((r) => r.data.rules), []);
  const [r, setR] = useState<any>(null);
  const [kw, setKw] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (load.data) setR({ ...load.data }); }, [load.data]);
  const canEdit = hasPermission("monitor_chats");
  if (load.loading && !r) return <div className="card"><SkeletonRows rows={6} cols={2} /></div>;
  if (!r) return <div className="card"><Empty icon="alert" title="Couldn't load rules" hint={load.error} /></div>;
  const set = (p: any) => setR((x: any) => ({ ...x, ...p }));
  const dirty = JSON.stringify(r) !== JSON.stringify(load.data);
  const save = async () => { setSaving(true); try { await adminApi.updateChatRules(r); toast.success("Rules saved"); load.reload(); } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); } };
  const addKw = () => { const k = kw.trim().toLowerCase(); if (k && !(r.customKeywords || []).includes(k)) set({ customKeywords: [...(r.customKeywords || []), k] }); setKw(""); };

  const DETECTORS: [string, string, string][] = [
    ["detectPersonalChat", "Personal / romantic chat", "Flirting, dating, “good morning”-style small talk, in English and Roman Urdu."],
    ["detectPhoneNumbers", "Phone numbers", "Sharing numbers to move the conversation off the app. (Calls are available in-app.)"],
    ["detectSocialHandles", "WhatsApp, Instagram, Snapchat…", "Moving to other platforms or sharing @handles."],
    ["detectLinks", "Links & websites", "External links and web addresses."],
    ["detectMoneyRequests", "Money & payment requests", "EasyPaisa, JazzCash, account numbers, “send money”. Blood must never be sold."],
    ["detectProfanity", "Abusive language", "Insults and profanity in English and Roman Urdu."],
  ];
  return (
    <div className="grid grid-stack" style={{ gridTemplateColumns: "minmax(0,1.5fr) minmax(0,1fr)", alignItems: "start" }}>
      <div style={{ display: "grid", gap: 16 }}>
        <div className="card">
          <div className="row" style={{ gap: 14 }}>
            <div style={{ flex: 1 }}><h2 className="card-title">Automatic scanning</h2><div className="muted" style={{ fontSize: 13 }}>Every chat message is checked after it's sent. Nothing is blocked — suspicious messages are flagged for your team.</div></div>
            <Switch checked={!!r.enabled} onChange={(v) => set({ enabled: v })} disabled={!canEdit} label="Automatic scanning" />
          </div>
          <div style={{ display: "grid", gap: 4, marginTop: 14, opacity: r.enabled ? 1 : 0.5 }}>
            {DETECTORS.map(([k, t, d]) => (
              <div key={k} className="row" style={{ gap: 12, padding: "9px 0", borderTop: "1px solid var(--border)" }}>
                <div style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>{t}</div><div className="faint" style={{ fontSize: 12.5 }}>{d}</div></div>
                <Switch checked={!!r[k]} onChange={(v) => set({ [k]: v })} disabled={!canEdit || !r.enabled} label={t} />
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 4 }}>Your own keywords</h2>
          <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Any message containing one of these gets flagged.</p>
          <div className="row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            {(r.customKeywords || []).length === 0 && <span className="faint">No custom keywords yet</span>}
            {(r.customKeywords || []).map((k: string) => <span key={k} className="badge badge-indigo" style={{ textTransform: "none" }}>{k}{canEdit && <button onClick={() => set({ customKeywords: r.customKeywords.filter((x: string) => x !== k) })} aria-label={`Remove ${k}`} style={{ background: "none", border: "none", cursor: "pointer", color: "inherit", padding: 0, display: "flex" }}><Icon name="x" size={12} /></button>}</span>)}
          </div>
          {canEdit && <div className="row" style={{ gap: 8 }}><input className="input" value={kw} onChange={(e) => setKw(e.target.value)} placeholder="Add a word or phrase" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addKw(); } }} /><button className="btn btn-outline" onClick={addKw}>Add</button></div>}
        </div>
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 4 }}>Automatic action for repeat offenders</h2>
          <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Counted over the last 30 days; flags you dismiss don't count. Set a number to 0 to turn a step off.</p>
          <div className="grid" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 12 }}>
            <div className="field"><label>Warn at</label><input className="input" type="number" min={0} disabled={!canEdit} value={r.autoWarnAtFlags} onChange={(e) => set({ autoWarnAtFlags: e.target.value })} /><span className="hint">flags</span></div>
            <div className="field"><label>Restrict chat at</label><input className="input" type="number" min={0} disabled={!canEdit} value={r.autoMuteAtFlags} onChange={(e) => set({ autoMuteAtFlags: e.target.value })} /><span className="hint">flags</span></div>
            <div className="field"><label>Restriction lasts</label><input className="input" type="number" min={1} disabled={!canEdit} value={r.autoMuteHours} onChange={(e) => set({ autoMuteHours: e.target.value })} /><span className="hint">hours</span></div>
          </div>
          <div className="field" style={{ marginTop: 12 }}><label>Warning message</label><textarea className="textarea" rows={3} maxLength={400} disabled={!canEdit} value={r.warningMessage} onChange={(e) => set({ warningMessage: e.target.value })} /></div>
        </div>
        {canEdit && <div className="row"><div className="spacer" />{dirty && <button className="btn btn-outline" onClick={() => setR({ ...load.data })}>Discard</button>}<button className="btn btn-primary" disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : "Save rules"}</button></div>}
      </div>

      <div style={{ display: "grid", gap: 16 }}>
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 10 }}>Most flagged this week</h2>
          {!topFlagged || topFlagged.length === 0 ? <span className="muted">No flags this week.</span> : topFlagged.map((t) => (
            <Link key={String(t.userId)} to={`/chat-monitor?user=${t.userId}`} className="row" style={{ padding: "8px 0", gap: 10 }}><Avatar name={t.name} size={28} /><span style={{ flex: 1 }}>{t.name}</span>{t.muted && <span className="badge badge-amber">restricted</span>}<span className="badge badge-coral num">{t.flags}</span></Link>
          ))}
        </div>
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 10 }}>Why messages get flagged</h2>
          {!byReason || byReason.length === 0 ? <span className="muted">Nothing yet.</span> : byReason.map((b) => <div key={b.reason} className="row" style={{ padding: "6px 0" }}><span style={{ flex: 1 }}>{REASON[b.reason]?.label || b.reason}</span><span className="num muted">{b.count}</span></div>)}
        </div>
        <div className="card" style={{ background: "var(--surface-alt)" }}>
          <h2 className="card-title" style={{ marginBottom: 6 }}>Being transparent with users</h2>
          <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>Because staff can read conversations, say so in your Privacy Policy and Terms (Content → Pages): that chat is for emergencies, is monitored for safety, and may be reviewed. Every view is logged under the staff member's name.</p>
        </div>
      </div>
    </div>
  );
}
