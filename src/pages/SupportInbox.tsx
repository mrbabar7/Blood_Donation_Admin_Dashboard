import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useRealtime } from "../context/RealtimeContext";
import { Avatar, BloodTag, Empty, PageHeader, SearchInput, Skeleton, useDebounced } from "../ui/kit";
import { Modal, useConfirm, useToast } from "../ui/overlays";
import Icon from "../ui/Icon";
import { clock, dayLabel, errMsg, fmtDuration, timeAgo } from "../ui/format";
import { useShortcuts } from "../ui/useShortcuts";
import { coalesce } from "../ui/schedule";
import { SLA_COLOR, buildTranscript, fillVars, fmtWait, loadDraft, saveDraft, slaTone, sortConversations, waitMinutes } from "../ui/supportUtils";

type Conv = {
  _id: string; userId: { _id: string; name: string; email?: string; isOnline?: boolean; profilePicture?: string };
  status: "open" | "resolved"; priority: string; tags: string[]; assignedTo?: string | null; assignedName?: string;
  unreadByAdmin: number; lastMessagePreview?: string; lastMessageAt: string; lastSenderType?: string; waitingSince?: string | null;
  userRole: "donor" | "seeker"; bloodType?: string | null;
};
// kind/cardId: "Report a Problem" tickets from a new-lifecycle request card (Step 9).
type Msg = { _id: string; senderType: "user" | "admin"; senderName: string; text: string; createdAt: string; isInternalNote?: boolean; kind?: "message" | "problem_report"; cardId?: string | null };
type Queue = "open" | "mine" | "unassigned" | "urgent" | "unread" | "resolved";

const PRIORITY: Record<string, { label: string; cls: string; color: string }> = {
  low: { label: "Low", cls: "badge-muted", color: "var(--border-strong)" }, normal: { label: "Normal", cls: "badge-muted", color: "transparent" },
  high: { label: "High", cls: "badge-amber", color: "var(--amber)" }, urgent: { label: "Urgent", cls: "badge-coral", color: "var(--crimson)" },
};
const QUEUES: { key: Queue; label: string; icon: string }[] = [
  { key: "open", label: "All open", icon: "inbox" }, { key: "mine", label: "Mine", icon: "user" }, { key: "unassigned", label: "Unassigned", icon: "users" },
  { key: "urgent", label: "Urgent", icon: "alert" }, { key: "unread", label: "Unread", icon: "bell" }, { key: "resolved", label: "Resolved", icon: "check" },
];
const SHORTCUTS: [string, string][] = [["J / K", "Next / previous conversation"], ["/", "Search conversations"], ["R", "Jump to the reply box"], ["Alt + R", "Resolve the open conversation"], ["Alt + N", "Switch between reply and internal note"], ["Enter", "Send (Shift+Enter for a new line)"], ["/ in the reply box", "Insert a saved reply — type to filter, ↑ ↓ Enter"], ["?", "Show this list"]];

/** Re-renders every `ms` so wait timers stay live without refetching. */
function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), ms); return () => window.clearInterval(id); }, [ms]);
  return now;
}

export default function SupportInbox() {
  const { admin } = useAdminAuth();
  const { subscribe, emit, connected } = useRealtime();
  const toast = useToast();
  const { confirm } = useConfirm();
  const [params, setParams] = useSearchParams();
  const selected = params.get("user");
  const now = useNow();

  // ----- list state -----
  const [queue, setQueue] = useState<Queue>("open");
  const [sort, setSort] = useState<"waiting" | "newest">("waiting");
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 300);
  const [convs, setConvs] = useState<Conv[]>([]);
  const [counts, setCounts] = useState<any>(null);
  const [listLoading, setListLoading] = useState(true);
  const [stats, setStats] = useState<any>(null);
  const [bulk, setBulk] = useState<string[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);

  const loadList = useCallback(async (silent = false) => {
    if (!silent) setListLoading(true);
    try {
      const base: any = { q: dq || undefined };
      if (queue === "resolved") base.status = "resolved";
      else { base.status = "open"; if (queue === "mine") base.assigned = "me"; if (queue === "unassigned") base.assigned = "unassigned"; if (queue === "unread") base.unread = true; }
      const res = await adminApi.listSupportConversations(base);
      let list: Conv[] = res.data.conversations;
      if (queue === "urgent") list = list.filter((c) => c.priority === "urgent" || c.priority === "high");
      setConvs(list);
      setCounts(res.data.counts);
    } catch (e) { if (!silent) toast.error(errMsg(e, "Couldn't load conversations")); }
    finally { setListLoading(false); }
  }, [queue, dq, toast]);
  const loadStats = useCallback(() => { adminApi.supportStats().then((r) => setStats(r.data.stats)).catch(() => {}); }, []);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { loadStats(); }, [loadStats]);
  // A busy inbox gets many events per second. The list + stats are refreshed together at most once a second
  // (the open conversation itself still updates immediately).
  const refreshSoon = useMemo(() => coalesce(() => { loadList(true); loadStats(); }, 1000), [loadList, loadStats]);
  useEffect(() => () => refreshSoon.cancel(), [refreshSoon]);
  useEffect(() => { setBulk([]); }, [queue, dq]);

  const visible = useMemo(() => sortConversations(convs, queue === "resolved" ? "newest" : sort), [convs, sort, queue]);

  // ----- thread state -----
  const [thread, setThread] = useState<{ messages: Msg[]; conversation: any; user: any; donor: any } | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [agents, setAgents] = useState<any[]>([]);
  const [canned, setCanned] = useState<any[]>([]);
  const [userTyping, setUserTyping] = useState(false);
  const typingTimer = useRef<number | null>(null);
  const selectedRef = useRef<string | null>(selected);
  selectedRef.current = selected;

  const loadThread = useCallback(async (userId: string, silent = false) => {
    if (!silent) setThreadLoading(true);
    try {
      const res = await adminApi.getSupportThread(userId);
      if (selectedRef.current === userId) setThread(res.data);
    } catch (e) { if (!silent) toast.error(errMsg(e, "Couldn't open this conversation")); }
    finally { if (!silent) setThreadLoading(false); }
  }, [toast]);

  useEffect(() => { setThread(null); setUserTyping(false); if (selected) loadThread(selected); }, [selected, loadThread]);
  useEffect(() => { adminApi.supportAgents().then((r) => setAgents(r.data.agents)).catch(() => {}); adminApi.listCannedReplies().then((r) => setCanned(r.data.replies)).catch(() => {}); }, []);

  // ----- tab title: "(3) Live support" while there is unanswered mail and the tab is in the background -----
  const [awayCount, setAwayCount] = useState(0);
  useEffect(() => {
    const base = "Live support";
    document.title = awayCount > 0 ? `(${awayCount}) ${base}` : document.title.replace(/^\(\d+\)\s/, "");
    return () => { document.title = document.title.replace(/^\(\d+\)\s/, ""); };
  }, [awayCount]);
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "visible") setAwayCount(0); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // ----- realtime -----
  useEffect(() => {
    const offs = [
      subscribe("support:new_message", (p: any) => {
        refreshSoon();
        if (p?.message?.senderType === "user" && document.visibilityState !== "visible") setAwayCount((n) => n + 1);
        if (p?.userId && p.userId === selectedRef.current) {
          loadThread(p.userId, true);
          if (p.message?.senderType === "user") setUserTyping(false);
        }
      }),
      subscribe("support:conversation_updated", (p: any) => { refreshSoon(); if (p?.userId === selectedRef.current) loadThread(p.userId, true); }),
      subscribe("support:read", () => refreshSoon()),
      subscribe("support:note", (p: any) => { if (p?.userId === selectedRef.current) loadThread(p.userId, true); }),
      subscribe("support:typing", (p: any) => {
        if (p?.userId !== selectedRef.current) return;
        setUserTyping(!!p.isTyping);
        if (typingTimer.current) window.clearTimeout(typingTimer.current);
        if (p.isTyping) typingTimer.current = window.setTimeout(() => setUserTyping(false), 5000);
      }),
    ];
    return () => offs.forEach((o) => o());
  }, [subscribe, refreshSoon, loadThread]);
  useEffect(() => { if (connected) { loadList(true); if (selectedRef.current) loadThread(selectedRef.current, true); } }, [connected]); // eslint-disable-line react-hooks/exhaustive-deps

  const select = useCallback((id: string | null) => { const n = new URLSearchParams(params); if (id) n.set("user", id); else n.delete("user"); setParams(n, { replace: true }); }, [params, setParams]);

  const patchConv = async (payload: any, okMsg?: string) => {
    if (!selected) return;
    try { await adminApi.updateSupportThread(selected, payload); if (okMsg) toast.success(okMsg); loadThread(selected, true); loadList(true); } catch (e) { toast.error(errMsg(e)); }
  };
  const resolve = async (skipConfirm = false) => {
    if (!selected) return;
    if (!skipConfirm && !(await confirm({ title: "Mark as resolved?", message: "The user gets a notification. If they write again the chat reopens automatically.", confirmLabel: "Resolve" }))) return;
    try { await adminApi.resolveSupportThread(selected); toast.success("Conversation resolved"); loadThread(selected, true); loadList(true); loadStats(); } catch (e) { toast.error(errMsg(e)); }
  };
  const reopen = async () => { if (!selected) return; try { await adminApi.reopenSupportThread(selected); toast.success("Conversation reopened"); loadThread(selected, true); loadList(true); loadStats(); } catch (e) { toast.error(errMsg(e)); } };

  // ----- bulk actions -----
  const [bulkBusy, setBulkBusy] = useState(false);
  const runBulk = async (kind: "resolve" | "assign" | "urgent") => {
    if (bulk.length === 0) return;
    if (kind === "resolve" && !(await confirm({ title: `Resolve ${bulk.length} conversation${bulk.length > 1 ? "s" : ""}?`, message: "Each customer gets the usual resolved notification.", confirmLabel: "Resolve all" }))) return;
    setBulkBusy(true);
    let failed = 0;
    for (const id of bulk) {
      try {
        if (kind === "resolve") await adminApi.resolveSupportThread(id);
        else if (kind === "assign") await adminApi.updateSupportThread(id, { assignedTo: admin?.id || null });
        else await adminApi.updateSupportThread(id, { priority: "urgent" });
      } catch { failed += 1; }
    }
    setBulkBusy(false); setBulk([]); loadList(true); loadStats();
    if (failed) toast.error(`${failed} of ${bulk.length} couldn't be updated`); else toast.success("Done");
  };

  // ----- keyboard shortcuts -----
  const [helpOpen, setHelpOpen] = useState(false);
  const idx = visible.findIndex((c) => c.userId._id === selected);
  const move = (d: number) => { if (visible.length === 0) return; const n = Math.min(visible.length - 1, Math.max(0, (idx < 0 ? (d > 0 ? -1 : visible.length) : idx) + d)); select(visible[n].userId._id); };
  useShortcuts({
    j: () => move(1), k: () => move(-1),
    "/": (e) => { e.preventDefault(); searchRef.current?.focus(); },
    r: (e) => { e.preventDefault(); document.getElementById("support-composer")?.focus(); },
    "alt+r": () => { if (thread?.conversation?.status === "open") resolve(); },
    "?": () => setHelpOpen(true),
  });

  const [cannedOpen, setCannedOpen] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const conv = thread?.conversation;
  const sUser = thread?.user;
  const toggleBulk = (id: string) => setBulk((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div>
      <PageHeader title="Live support" subtitle="Your team's shared inbox. Customers wait in real time — the longest wait is always at the top."
        actions={<>
          <span className="row hide-sm" style={{ gap: 7, fontSize: 12.5, color: "var(--text-secondary)" }}><span className={`pulse-dot ${connected ? "" : "off"}`} />{connected ? "Live" : "Reconnecting…"}</span>
          <button className="btn btn-ghost btn-icon" onClick={() => setHelpOpen(true)} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"><Icon name="key" size={17} /></button>
          <button className="btn btn-outline" onClick={() => setCannedOpen(true)}><Icon name="bolt" size={16} />Saved replies</button>
          <button className="btn btn-primary" onClick={() => setNewChatOpen(true)}><Icon name="plus" size={16} />New message</button>
        </>} />

      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(5, minmax(0,1fr))", marginBottom: 14 }}>
        {[
          { l: "Open chats", v: stats?.open, icon: "inbox" },
          { l: "Waiting for reply", v: stats?.unread, hot: (stats?.unread || 0) > 0, icon: "chat" },
          { l: "Waiting 15+ min", v: stats?.waitingLong, hot: (stats?.waitingLong || 0) > 0, icon: "clock" },
          { l: "Resolved today", v: stats?.resolvedToday, icon: "check" },
          { l: "Avg first reply", v: stats ? fmtDuration(stats.avgFirstResponseSeconds) : undefined, icon: "bolt" },
        ].map((k) => (
          <div className="card row" key={k.l} style={{ padding: "12px 14px", gap: 12 }}>
            <span style={{ width: 34, height: 34, borderRadius: 10, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none", background: k.hot ? "var(--crimson-soft)" : "var(--surface-alt)", color: k.hot ? "var(--crimson)" : "var(--text-secondary)" }}><Icon name={k.icon} size={17} /></span>
            <div style={{ minWidth: 0 }}>
              <div className="muted truncate" style={{ fontSize: 12 }}>{k.l}</div>
              {k.v === undefined ? <Skeleton h={20} w={46} /> : <div className="num" style={{ fontFamily: "var(--font-display)", fontSize: 21, fontWeight: 650, color: k.hot ? "var(--crimson)" : undefined, lineHeight: 1.15 }}>{k.v}</div>}
            </div>
          </div>
        ))}
      </div>

      <div className={`support-grid ${selected ? "has-thread" : ""}`}>
        {/* -------- conversation list -------- */}
        <div className="support-list">
          <div style={{ padding: 12, display: "grid", gap: 10, borderBottom: "1px solid var(--border)" }}>
            <SearchInput value={q} onChange={setQ} placeholder="Search name, email, message  ( / )" width="100%" inputRef={searchRef} />
            <div className="queue-chips">
              {QUEUES.map((c) => {
                const n = counts ? ({ open: counts.open, mine: counts.mine, unassigned: counts.unassigned, urgent: counts.urgent, unread: counts.unread, resolved: undefined } as Record<string, number | undefined>)[c.key] : undefined;
                return (
                  <button key={c.key} className={`qchip ${queue === c.key ? "on" : ""}`} onClick={() => setQueue(c.key)}>
                    {c.label}{n !== undefined && n > 0 && <span className={`qcount ${(c.key === "urgent" || c.key === "unread") ? "hot" : ""}`}>{n}</span>}
                  </button>
                );
              })}
            </div>
            <div className="row" style={{ gap: 8 }}>
              <label className="row faint" style={{ gap: 6, fontSize: 12 }}>
                <input type="checkbox" checked={visible.length > 0 && bulk.length === visible.length} onChange={() => setBulk(bulk.length === visible.length ? [] : visible.map((c) => c.userId._id))} aria-label="Select all" />Select all
              </label>
              <div className="spacer" />
              {queue !== "resolved" && (
                <select className="select" style={{ width: 150, height: 30, fontSize: 12.5 }} value={sort} onChange={(e) => setSort(e.target.value as "waiting" | "newest")} aria-label="Sort">
                  <option value="waiting">Longest waiting first</option><option value="newest">Newest activity</option>
                </select>
              )}
            </div>
            {bulk.length > 0 && (
              <div className="row" style={{ gap: 6, flexWrap: "wrap", padding: "8px 10px", borderRadius: 10, background: "var(--surface-alt)" }}>
                <strong style={{ fontSize: 12.5 }}>{bulk.length} selected</strong><div className="spacer" />
                <button className="btn btn-sm btn-outline" disabled={bulkBusy} onClick={() => runBulk("assign")}><Icon name="user" size={13} />Take</button>
                <button className="btn btn-sm btn-outline" disabled={bulkBusy} onClick={() => runBulk("urgent")}><Icon name="alert" size={13} />Urgent</button>
                <button className="btn btn-sm btn-primary" disabled={bulkBusy} onClick={() => runBulk("resolve")}><Icon name="check" size={13} />Resolve</button>
              </div>
            )}
          </div>
          <div style={{ overflowY: "auto", flex: 1 }} className="scrollbar-thin">
            {listLoading && convs.length === 0 ? (
              <div style={{ padding: 14, display: "grid", gap: 16 }}>{[0, 1, 2, 3, 4].map((i) => <div key={i} className="row" style={{ gap: 11 }}><Skeleton w={34} h={34} r={17} /><div style={{ flex: 1, display: "grid", gap: 6 }}><Skeleton h={12} w="60%" /><Skeleton h={10} w="90%" /></div></div>)}</div>
            ) : visible.length === 0 ? (
              <Empty icon="inbox" title={q ? "No matching conversations" : queue === "resolved" ? "Nothing resolved yet" : "Inbox zero 🎉"} hint={q ? "Try a different search." : "New messages from users appear here instantly."} />
            ) : visible.map((c) => {
              const mins = waitMinutes(c.waitingSince, now);
              const tone = slaTone(mins);
              const pri = PRIORITY[c.priority] || PRIORITY.normal;
              const mine = c.assignedTo && c.assignedTo === admin?.id;
              return (
                <div key={c._id} className={`conv-row ${selected === c.userId._id ? "on" : ""} ${c.unreadByAdmin > 0 ? "unread" : ""}`} style={{ boxShadow: `inset 3px 0 0 ${pri.color}` }} onClick={() => select(c.userId._id)}>
                  <input type="checkbox" checked={bulk.includes(c.userId._id)} onClick={(e) => e.stopPropagation()} onChange={() => toggleBulk(c.userId._id)} aria-label={`Select ${c.userId.name}`} style={{ marginTop: 11 }} />
                  <Avatar name={c.userId.name} src={c.userId.profilePicture} online={c.userId.isOnline} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row" style={{ gap: 6 }}>
                      <span className="conv-name truncate" style={{ flex: 1 }}>{c.userId.name}</span>
                      {mins !== null && c.status === "open" ? <span className="sla" style={{ color: SLA_COLOR[tone] }} title="Time the customer has been waiting"><Icon name="clock" size={11} />{fmtWait(mins)}</span> : <span className="faint" style={{ fontSize: 11.5, flex: "none" }}>{timeAgo(c.lastMessageAt)}</span>}
                    </div>
                    <div className="row" style={{ gap: 6, marginTop: 2 }}>
                      <span className="truncate muted" style={{ fontSize: 13, flex: 1 }}>{c.lastSenderType === "admin" ? "You: " : ""}{c.lastMessagePreview || "No messages yet"}</span>
                      {c.unreadByAdmin > 0 && <span className="badge num" style={{ background: "var(--crimson)", color: "#fff", padding: "0 7px" }}>{c.unreadByAdmin}</span>}
                    </div>
                    <div className="row" style={{ gap: 5, marginTop: 6, flexWrap: "wrap" }}>
                      <span className={`badge ${c.userRole === "donor" ? "badge-coral" : "badge-indigo"}`} style={{ fontSize: 11 }}>{c.userRole}</span>
                      {c.bloodType && <span className="blood" style={{ transform: "scale(.85)", transformOrigin: "left" }}>{c.bloodType}</span>}
                      {c.priority !== "normal" && PRIORITY[c.priority] && <span className={`badge ${pri.cls}`} style={{ fontSize: 11 }}>{pri.label}</span>}
                      {c.tags.slice(0, 2).map((t) => <span key={t} className="badge badge-muted" style={{ fontSize: 11, textTransform: "none" }}>{t}</span>)}
                      {c.status === "open" && !c.assignedTo && <span className="faint" style={{ fontSize: 11.5 }}>· unassigned</span>}
                      {c.assignedName && <span className="faint" style={{ fontSize: 11.5 }}>· {mine ? "you" : c.assignedName}</span>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* -------- thread -------- */}
        <div className="support-thread">
          {!selected ? (
            <Empty icon="chat" title="Select a conversation" hint="Pick a chat on the left. Tip: press J / K to move through the queue, or ? for all shortcuts." />
          ) : threadLoading && !thread ? (
            <div style={{ padding: 20, display: "grid", gap: 14 }}><Skeleton h={40} w="50%" /><Skeleton h={40} w="35%" /><Skeleton h={40} w="60%" /></div>
          ) : !thread || !sUser ? (
            <Empty icon="alert" title="This user no longer exists" action={<button className="btn btn-outline" onClick={() => select(null)}>Back</button>} />
          ) : (
            <Thread
              key={selected} userId={selected} thread={thread} userTyping={userTyping} canned={canned} now={now}
              emitTyping={(isTyping) => emit("support:admin_typing", { userId: selected, isTyping })}
              onSent={() => { loadThread(selected, true); loadList(true); loadStats(); }}
              onBack={() => select(null)} onResolve={() => resolve()} onResolveNow={() => resolve(true)} onReopen={reopen} onPatch={patchConv}
              agents={agents} adminId={admin?.id} adminName={admin?.name || "Support"}
            />
          )}
        </div>

        {/* -------- context panel -------- */}
        {selected && thread && sUser && (
          <aside className="support-side scrollbar-thin">
            <div style={{ textAlign: "center", marginBottom: 14 }}>
              <Avatar name={sUser.name} src={sUser.profilePicture} online={sUser.isOnline} size={60} />
              <div style={{ fontFamily: "var(--font-display)", fontWeight: 600, fontSize: 16, marginTop: 8 }}>{sUser.name}</div>
              <div className="row" style={{ justifyContent: "center", gap: 6, marginTop: 6 }}>
                <span className={`badge ${sUser.role === "donor" ? "badge-coral" : "badge-indigo"}`}>{sUser.role}</span><BloodTag type={thread.donor?.bloodType} />
              </div>
            </div>
            <dl style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: "9px 8px", margin: "0 0 14px", fontSize: 13 }}>
              <dt className="muted">Email</dt><dd className="row" style={{ margin: 0, gap: 4, minWidth: 0 }}><span className="truncate">{sUser.email || "—"}</span>{sUser.email && <CopyButton value={sUser.email} label="email" />}</dd>
              <dt className="muted">Phone</dt><dd className="row" style={{ margin: 0, gap: 4 }}><span>{sUser.phone || "—"}</span>{sUser.phone && <CopyButton value={sUser.phone} label="phone" />}</dd>
              <dt className="muted">Status</dt><dd style={{ margin: 0 }}>{sUser.isBanned ? "Banned" : sUser.isOnline ? "Online" : `Seen ${timeAgo(sUser.lastSeen)}`}</dd>
              {thread.donor && <><dt className="muted">Location</dt><dd style={{ margin: 0 }}>{[thread.donor.district, thread.donor.province].filter(Boolean).join(", ") || "—"}</dd></>}
              {conv && <><dt className="muted">Started</dt><dd style={{ margin: 0 }}>{timeAgo(conv.createdAt || thread.messages[0]?.createdAt)}</dd><dt className="muted">Messages</dt><dd style={{ margin: 0 }}>{thread.messages.filter((m) => !m.isInternalNote).length}</dd></>}
            </dl>
            <div className="row" style={{ gap: 6, marginBottom: 16 }}>
              <Link to={`/users?open=${selected}`} className="btn btn-outline btn-sm" style={{ flex: 1 }}><Icon name="user" size={14} />Profile</Link>
              <Link to={`/calls?q=${encodeURIComponent(sUser.name)}`} className="btn btn-outline btn-sm" style={{ flex: 1 }}><Icon name="phone" size={14} />Calls</Link>
            </div>
            {conv && <TagEditor tags={conv.tags || []} onChange={(tags) => patchConv({ tags })} />}
            <div style={{ marginTop: 18 }}>
              <div className="muted" style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>Export</div>
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <button className="btn btn-outline btn-sm" onClick={() => downloadTranscript(sUser.name, thread.messages, false)}><Icon name="download" size={13} />Transcript</button>
                <button className="btn btn-ghost btn-sm" onClick={() => downloadTranscript(sUser.name, thread.messages, true)} title="Includes private staff notes — don't share">+ notes</button>
              </div>
            </div>
          </aside>
        )}
      </div>

      <CannedModal open={cannedOpen} onClose={() => setCannedOpen(false)} replies={canned} onChange={() => adminApi.listCannedReplies().then((r) => setCanned(r.data.replies))} />
      <NewChatModal open={newChatOpen} onClose={() => setNewChatOpen(false)} onStarted={(id) => { setNewChatOpen(false); setQueue("open"); select(id); loadList(true); }} />
      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title="Keyboard shortcuts">
        <div style={{ display: "grid", gap: 2 }}>
          {SHORTCUTS.map(([k, d]) => <div key={k} className="row" style={{ padding: "9px 4px", borderBottom: "1px solid var(--border)", gap: 12 }}><kbd className="kbd">{k}</kbd><span style={{ fontSize: 13.5 }}>{d}</span></div>)}
        </div>
        <p className="faint" style={{ fontSize: 12, margin: "12px 0 0" }}>Single-key shortcuts are paused while you are typing in a field.</p>
      </Modal>
    </div>
  );
}

function downloadTranscript(customer: string, messages: Msg[], includeNotes: boolean) {
  const text = buildTranscript({ customer, messages, includeNotes });
  const url = URL.createObjectURL(new Blob(["\ufeff", text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = `support-${customer.replace(/[^\w]+/g, "-").toLowerCase()}-${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const toast = useToast();
  return <button className="btn btn-ghost btn-icon btn-sm" style={{ width: 24, height: 24 }} aria-label={`Copy ${label}`} onClick={() => { navigator.clipboard?.writeText(value).then(() => toast.success(`Copied ${label}`)).catch(() => toast.error("Couldn't copy")); }}><Icon name="copy" size={13} /></button>;
}

/* ============================ Thread ============================ */
function Thread({ userId, thread, userTyping, canned, now, emitTyping, onSent, onBack, onResolve, onResolveNow, onReopen, onPatch, agents, adminId, adminName }: {
  userId: string; thread: any; userTyping: boolean; canned: any[]; now: number; emitTyping: (t: boolean) => void; onSent: () => void; onBack: () => void;
  onResolve: () => void; onResolveNow: () => void; onReopen: () => void; onPatch: (p: any, ok?: string) => void; agents: any[]; adminId?: string; adminName: string;
}) {
  const toast = useToast();
  const [text, setText] = useState(() => loadDraft(userId));
  const [mode, setMode] = useState<"reply" | "note">("reply");
  const [sending, setSending] = useState(false);
  const [slash, setSlash] = useState<{ q: string; i: number } | null>(null);
  const [pending, setPending] = useState<Msg[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const typingSent = useRef(false);
  const stopTimer = useRef<number | null>(null);

  const messages: Msg[] = thread.messages;
  const conv = thread.conversation;
  const resolved = conv?.status === "resolved";
  const customer: string = thread.user.name;
  const mins = waitMinutes(conv?.waitingSince, now);
  const tone = slaTone(mins);
  const mine = !!conv?.assignedTo && conv.assignedTo === adminId;

  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [messages.length, pending.length, userTyping]);
  useEffect(() => () => { if (typingSent.current) emitTyping(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { saveDraft(userId, text); }, [userId, text]);
  useShortcuts({ "alt+n": () => setMode((m) => (m === "reply" ? "note" : "reply")) });

  const onType = (v: string) => {
    setText(v);
    // "/" at the start of the message opens saved replies, filtered by what follows.
    const m = /^\/([^\n]*)$/.exec(v);
    setSlash(m && mode === "reply" ? { q: m[1].toLowerCase(), i: 0 } : null);
    if (mode !== "reply") return;
    if (!typingSent.current && v) { typingSent.current = true; emitTyping(true); }
    if (stopTimer.current) window.clearTimeout(stopTimer.current);
    stopTimer.current = window.setTimeout(() => { if (typingSent.current) { typingSent.current = false; emitTyping(false); } }, 2500);
  };

  const matches = slash ? canned.filter((r) => `${r.title} ${r.category}`.toLowerCase().includes(slash.q)).slice(0, 6) : [];
  const insertReply = (r: any) => { setText(fillVars(r.text, { name: customer, agent: adminName })); setSlash(null); document.getElementById("support-composer")?.focus(); };

  const send = async (thenResolve = false) => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    const temp: Msg = { _id: `tmp-${Date.now()}`, senderType: "admin", senderName: "You", text: body, createdAt: new Date().toISOString(), isInternalNote: mode === "note" };
    setPending((p) => [...p, temp]);
    setText(""); setSlash(null);
    if (typingSent.current) { typingSent.current = false; emitTyping(false); }
    try {
      if (mode === "note") await adminApi.addSupportNote(userId, body); else await adminApi.replySupportThread(userId, body);
      setPending((p) => p.filter((m) => m._id !== temp._id));
      if (thenResolve && mode === "reply") onResolveNow();
      onSent();
    } catch (e) {
      setPending((p) => p.filter((m) => m._id !== temp._id));
      setText(body);
      toast.error(errMsg(e, "Message not sent"));
    } finally { setSending(false); }
  };

  const grouped = useMemo(() => {
    const all = [...messages, ...pending];
    const out: { day: string; items: Msg[] }[] = [];
    all.forEach((m) => {
      const day = dayLabel(m.createdAt);
      const last = out[out.length - 1];
      if (last && last.day === day) last.items.push(m); else out.push({ day, items: [m] });
    });
    return out;
  }, [messages, pending]);

  const quick = canned.slice(0, 4);

  return (
    <>
      <div className="row" style={{ padding: "12px 16px", borderBottom: "1px solid var(--border)", gap: 10, flexWrap: "wrap" }}>
        <button className="btn btn-ghost btn-icon btn-sm mobile-only" onClick={onBack} aria-label="Back"><Icon name="chevleft" size={17} /></button>
        <Avatar name={customer} src={thread.user.profilePicture} online={thread.user.isOnline} size={36} />
        <div style={{ minWidth: 0 }}>
          <div className="truncate" style={{ fontWeight: 600 }}>{customer}</div>
          <div className="faint" style={{ fontSize: 12 }}>{thread.user.isOnline ? "Online now" : `Last seen ${timeAgo(thread.user.lastSeen)}`}</div>
        </div>
        {mins !== null && !resolved && <span className="sla big" style={{ color: SLA_COLOR[tone], borderColor: SLA_COLOR[tone] }}><Icon name="clock" size={13} />Waiting {fmtWait(mins)}</span>}
        <div className="spacer" />
        {conv && (
          <>
            {!resolved && !mine && <button className="btn btn-outline btn-sm" onClick={() => onPatch({ assignedTo: adminId || null }, "Assigned to you")}><Icon name="user" size={14} />Take it</button>}
            <select className="select" style={{ width: 100, height: 32, paddingLeft: 8 }} value={conv.priority || "normal"} onChange={(e) => onPatch({ priority: e.target.value }, "Priority updated")} aria-label="Priority">
              <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
            </select>
            <select className="select" style={{ width: 128, height: 32, paddingLeft: 8 }} value={conv.assignedTo || ""} onChange={(e) => onPatch({ assignedTo: e.target.value || null }, "Assignee updated")} aria-label="Assignee">
              <option value="">Unassigned</option>
              {agents.map((a) => <option key={a._id} value={a._id}>{a._id === adminId ? `${a.name} (you)` : a.name}</option>)}
            </select>
            {resolved
              ? <button className="btn btn-outline btn-sm" onClick={onReopen}><Icon name="refresh" size={14} />Reopen</button>
              : <button className="btn btn-primary btn-sm" onClick={onResolve} title="Alt + R"><Icon name="check" size={14} />Resolve</button>}
          </>
        )}
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "16px 18px", display: "flex", flexDirection: "column", gap: 4, background: "var(--surface-alt)" }} className="scrollbar-thin">
        {grouped.length === 0 && <Empty icon="chat" title="No messages yet" hint="Write below to start the conversation." />}
        {grouped.map((g) => (
          <React.Fragment key={g.day}>
            <div style={{ textAlign: "center", margin: "10px 0" }}><span className="badge badge-muted">{g.day}</span></div>
            {g.items.map((m) => {
              const mineMsg = m.senderType === "admin";
              if (m.isInternalNote) {
                return (
                  <div key={m._id} style={{ alignSelf: "center", maxWidth: "80%", margin: "4px 0" }}>
                    <div className="bubble note"><div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 2, display: "flex", gap: 5, alignItems: "center" }}><Icon name="note" size={12} />Internal note · {m.senderName}</div>{m.text}</div>
                    <div className="faint" style={{ fontSize: 11, textAlign: "center", marginTop: 2 }}>{clock(m.createdAt)} · only staff can see this</div>
                  </div>
                );
              }
              return (
                <div key={m._id} style={{ alignSelf: mineMsg ? "flex-end" : "flex-start", maxWidth: "78%", opacity: m._id.startsWith("tmp-") ? 0.6 : 1 }}>
                  <div className={`bubble ${mineMsg ? "out" : "in"}`}>{m.text}</div>
                  {m.kind === "problem_report" && m.cardId ? (
                    <Link to={`/requests/v2/${m.cardId}`} className="badge badge-coral" style={{ display: "inline-flex", gap: 4, alignItems: "center", marginTop: 4 }}>
                      <Icon name="alert" size={11} />Report a Problem · open request #{String(m.cardId).slice(-6).toUpperCase()}
                    </Link>
                  ) : null}
                  <div className="faint" style={{ fontSize: 11, marginTop: 2, textAlign: mineMsg ? "right" : "left" }}>{mineMsg ? `${m.senderName} · ` : ""}{clock(m.createdAt)}{m._id.startsWith("tmp-") ? " · sending…" : ""}</div>
                </div>
              );
            })}
          </React.Fragment>
        ))}
        {userTyping && <div className="bubble in typing" style={{ alignSelf: "flex-start", padding: "10px 14px" }} aria-label="User is typing"><span /><span /><span /></div>}
        <div ref={endRef} />
      </div>

      <div style={{ padding: 12, borderTop: "1px solid var(--border)", background: mode === "note" ? "var(--bubble-note)" : "var(--surface)", position: "relative" }}>
        {slash && (
          <div className="card card-flush" style={{ position: "absolute", bottom: "calc(100% - 4px)", left: 12, right: 12, zIndex: 20, maxHeight: 250, overflowY: "auto", boxShadow: "var(--shadow-pop)" }} role="listbox" aria-label="Saved replies">
            <div className="faint" style={{ padding: "8px 12px 4px", fontSize: 11.5, fontWeight: 600 }}>SAVED REPLIES · ↑ ↓ to choose, Enter to insert, Esc to close</div>
            {matches.length === 0 ? <div className="muted" style={{ padding: "10px 12px 14px", fontSize: 13 }}>{canned.length === 0 ? "No saved replies yet — add some with “Saved replies” at the top." : "No saved reply matches."}</div>
              : matches.map((r, i) => (
                <div key={r._id} role="option" aria-selected={i === slash.i} className={`conv-row ${i === slash.i ? "on" : ""}`} style={{ flexDirection: "column", gap: 2 }} onMouseEnter={() => setSlash({ ...slash, i })} onMouseDown={(e) => { e.preventDefault(); insertReply(r); }}>
                  <div className="row" style={{ gap: 8 }}><strong>/{r.title}</strong><span className="badge badge-muted" style={{ fontSize: 11 }}>{r.category}</span></div>
                  <div className="muted truncate" style={{ fontSize: 12.5, maxWidth: "100%" }}>{fillVars(r.text, { name: customer, agent: adminName })}</div>
                </div>
              ))}
          </div>
        )}
        <div className="row" style={{ marginBottom: 8, gap: 8, flexWrap: "wrap" }}>
          <div className="seg">
            <button className={mode === "reply" ? "on" : ""} onClick={() => setMode("reply")}><Icon name="send" size={14} />Reply</button>
            <button className={mode === "note" ? "on" : ""} onClick={() => setMode("note")} title="Alt + N"><Icon name="note" size={14} />Internal note</button>
          </div>
          {mode === "reply" && quick.map((r) => <button key={r._id} className="btn btn-ghost btn-sm hide-sm" style={{ maxWidth: 150 }} onClick={() => insertReply(r)} title={r.text}><Icon name="bolt" size={12} /><span className="truncate">{r.title}</span></button>)}
          <div className="spacer" />
          <span className="faint" style={{ fontSize: 11.5 }}>Draft saved · type <kbd className="kbd">/</kbd> for saved replies</span>
        </div>
        <div className="row" style={{ alignItems: "flex-end", gap: 10 }}>
          <textarea id="support-composer" className="textarea" rows={2} style={{ flex: 1, maxHeight: 140 }} value={text} maxLength={4000}
            placeholder={mode === "note" ? "Private note for the team…" : resolved ? "This chat is resolved — replying reopens it" : "Write a reply…  (Enter to send, Shift+Enter for a new line)"}
            onChange={(e) => onType(e.target.value)}
            onKeyDown={(e) => {
              if (slash && matches.length > 0) {
                if (e.key === "ArrowDown") { e.preventDefault(); setSlash({ ...slash, i: (slash.i + 1) % matches.length }); return; }
                if (e.key === "ArrowUp") { e.preventDefault(); setSlash({ ...slash, i: (slash.i - 1 + matches.length) % matches.length }); return; }
                if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); insertReply(matches[slash.i]); return; }
              }
              if (e.key === "Escape" && slash) { e.preventDefault(); setSlash(null); return; }
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(false); }
            }} />
          <div style={{ display: "grid", gap: 6 }}>
            <button className="btn btn-primary" style={{ height: 40 }} disabled={!text.trim() || sending} onClick={() => send(false)}><Icon name={mode === "note" ? "note" : "send"} size={16} />{mode === "note" ? "Add note" : "Send"}</button>
            {mode === "reply" && !resolved && <button className="btn btn-outline btn-sm" disabled={!text.trim() || sending} onClick={() => send(true)} title="Send this reply, then mark the chat resolved"><Icon name="check" size={13} />Send &amp; resolve</button>}
          </div>
        </div>
        <div className="faint" style={{ fontSize: 11, textAlign: "right", marginTop: 4 }}>{text.length}/4000</div>
      </div>
    </>
  );
}

function TagEditor({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const [v, setV] = useState("");
  const SUGGEST = ["donation", "request", "account", "bug", "feedback", "urgent-case"];
  const add = (raw: string) => { const t = raw.trim().toLowerCase(); if (t && !tags.includes(t) && tags.length < 8) onChange([...tags, t]); setV(""); };
  return (
    <div>
      <div className="muted" style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>Tags</div>
      <div className="row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
        {tags.length === 0 && <span className="faint" style={{ fontSize: 12.5 }}>No tags yet</span>}
        {tags.map((t) => (
          <span key={t} className="badge badge-indigo" style={{ textTransform: "none" }}>{t}<button onClick={() => onChange(tags.filter((x) => x !== t))} aria-label={`Remove ${t}`} style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", padding: "0 0 0 4px" }}>×</button></span>
        ))}
      </div>
      <input className="input" style={{ height: 32 }} value={v} maxLength={24} placeholder="Add a tag, press Enter" onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(v); } }} />
      <div className="row" style={{ gap: 5, flexWrap: "wrap", marginTop: 8 }}>
        {SUGGEST.filter((s) => !tags.includes(s)).slice(0, 4).map((s) => <button key={s} className="btn btn-ghost btn-sm" style={{ height: 24, fontSize: 11.5, padding: "0 8px" }} onClick={() => add(s)}>+ {s}</button>)}
      </div>
    </div>
  );
}

/* ============================ Modals ============================ */
function CannedModal({ open, onClose, replies, onChange }: { open: boolean; onClose: () => void; replies: any[]; onChange: () => void }) {
  const toast = useToast();
  const { confirm } = useConfirm();
  const [editing, setEditing] = useState<any | null>(null);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [category, setCategory] = useState("general");
  useEffect(() => { if (!open) setEditing(null); }, [open]);
  const start = (r?: any) => { setEditing(r || {}); setTitle(r?.title || ""); setText(r?.text || ""); setCategory(r?.category || "general"); };
  const save = async () => {
    try {
      if (editing?._id) await adminApi.updateCannedReply(editing._id, { title, text, category }); else await adminApi.createCannedReply({ title, text, category });
      toast.success("Saved reply stored"); setEditing(null); onChange();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const del = async (r: any) => { if (await confirm({ title: `Delete “${r.title}”?`, confirmLabel: "Delete", danger: true })) { try { await adminApi.deleteCannedReply(r._id); onChange(); } catch (e) { toast.error(errMsg(e)); } } };
  return (
    <Modal open={open} onClose={onClose} title="Saved replies" wide
      footer={editing ? <><button className="btn btn-outline" onClick={() => setEditing(null)}>Back</button><button className="btn btn-primary" disabled={!title.trim() || !text.trim()} onClick={save}>Save reply</button></> : <><button className="btn btn-outline" onClick={onClose}>Close</button><button className="btn btn-primary" onClick={() => start()}><Icon name="plus" size={15} />New reply</button></>}>
      {editing ? (
        <div style={{ display: "grid", gap: 12 }}>
          <div className="grid" style={{ gridTemplateColumns: "2fr 1fr", gap: 12 }}>
            <div className="field"><label>Title</label><input className="input" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. How to become a donor" /></div>
            <div className="field"><label>Category</label><input className="input" maxLength={40} value={category} onChange={(e) => setCategory(e.target.value)} /></div>
          </div>
          <div className="field"><label>Reply text</label><textarea className="textarea" rows={6} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
            <span className="faint" style={{ fontSize: 12 }}>You can use <code>{"{name}"}</code>, <code>{"{firstName}"}</code> and <code>{"{agent}"}</code> — they're filled in for each customer. In a chat, type <code>/</code> to insert it.</span></div>
        </div>
      ) : replies.length === 0 ? (
        <Empty icon="bolt" title="No saved replies yet" hint="Save the answers you type most often and insert them in a second by typing / in any chat." />
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {replies.map((r) => (
            <div key={r._id} className="row" style={{ gap: 12, padding: "10px 12px", background: "var(--surface-alt)", borderRadius: 10, alignItems: "flex-start" }}>
              <div style={{ flex: 1, minWidth: 0 }}><div className="row" style={{ gap: 8 }}><strong>/{r.title}</strong><span className="badge badge-muted">{r.category}</span></div><div className="muted" style={{ fontSize: 13, marginTop: 3, whiteSpace: "pre-wrap" }}>{r.text}</div></div>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => start(r)} aria-label="Edit"><Icon name="edit" size={15} /></button>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => del(r)} aria-label="Delete"><Icon name="trash" size={15} /></button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function NewChatModal({ open, onClose, onStarted }: { open: boolean; onClose: () => void; onStarted: (userId: string) => void }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim(), 300);
  const [results, setResults] = useState<any[]>([]);
  const [picked, setPicked] = useState<any | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setQ(""); setResults([]); setPicked(null); setText(""); } }, [open]);
  useEffect(() => {
    if (!open || dq.length < 2) { setResults([]); return; }
    let off = false;
    adminApi.listUsers({ q: dq, limit: 6 }).then((r) => { if (!off) setResults(r.data.users); }).catch(() => {});
    return () => { off = true; };
  }, [dq, open]);
  const send = async () => {
    if (!picked) return;
    setBusy(true);
    try { await adminApi.startSupportThread({ userId: picked._id, text: text.trim() }); toast.success("Message sent"); onStarted(picked._id); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Message a user"
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!picked || !text.trim() || busy} onClick={send}><Icon name="send" size={15} />Send</button></>}>
      <div style={{ display: "grid", gap: 12 }}>
        {picked ? (
          <div className="row" style={{ gap: 10, padding: "8px 12px", background: "var(--surface-alt)", borderRadius: 10 }}>
            <Avatar name={picked.name} src={picked.profilePicture} size={30} /><div style={{ flex: 1 }}><strong>{picked.name}</strong><div className="faint" style={{ fontSize: 12 }}>{picked.email || picked.phone}</div></div>
            <button className="btn btn-ghost btn-sm" onClick={() => setPicked(null)}>Change</button>
          </div>
        ) : (
          <div>
            <SearchInput value={q} onChange={setQ} placeholder="Find a user by name, email or phone" width="100%" />
            <div style={{ marginTop: 8, display: "grid" }}>
              {results.map((u) => (
                <div key={u._id} className="conv-row" onClick={() => setPicked(u)} style={{ borderRadius: 10, border: "none" }}>
                  <Avatar name={u.name} src={u.profilePicture} size={30} /><div><strong>{u.name}</strong><div className="faint" style={{ fontSize: 12 }}>{u.role} · {u.email || u.phone}</div></div>
                </div>
              ))}
              {dq.length >= 2 && results.length === 0 && <div className="muted" style={{ padding: 10 }}>No users found.</div>}
            </div>
          </div>
        )}
        <div className="field"><label>Message</label><textarea className="textarea" rows={4} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="They'll see it in the app's Help Center chat." /></div>
      </div>
    </Modal>
  );
}
