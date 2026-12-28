import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useRealtime } from "../context/RealtimeContext";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useSupportCall } from "../context/SupportCallContext";
import { Avatar, Empty, PageHeader, Pager, SearchInput, SkeletonRows, Switch, Tabs, useDebounced, useLoad } from "../ui/kit";
import { Drawer, useToast } from "../ui/overlays";
import ExportButton from "../ui/ExportButton";
import Icon from "../ui/Icon";
import { startLevelMeter } from "../ui/audio";
import { errMsg, fmtDate, fmtDuration, timeAgo } from "../ui/format";

type Call = {
  _id: string; userId: string; userName: string; userRole: string; status: string; startedAt: string; answeredAt?: string | null; endedAt?: string | null;
  durationSeconds: number; waitSeconds: number; agentName?: string; endReason?: string; notes?: string; disposition?: string; tags?: string[];
  user?: { phone?: string; email?: string; profilePicture?: string; isOnline?: boolean } | null;
};
const STATUS: Record<string, { label: string; cls: string }> = {
  ringing: { label: "Ringing", cls: "badge-amber" }, active: { label: "On call", cls: "badge-success" }, completed: { label: "Completed", cls: "badge-success" },
  missed: { label: "Missed", cls: "badge-coral" }, cancelled: { label: "Caller hung up", cls: "badge-muted" },
};
const OUTCOME: Record<string, string> = { resolved: "Resolved", follow_up: "Needs follow-up", escalated: "Escalated", no_issue: "No issue", other: "Other" };
const END_REASON: Record<string, string> = { ended: "Ended normally", caller_cancelled: "Caller hung up before an answer", no_answer: "Nobody answered in time", no_agents: "No agent was available", agent_disconnected: "Agent disconnected" };

export default function SupportCalls() {
  const { hasPermission } = useAdminAuth();
  // Reached by typing the address: the menu hides it, and the server refuses the data either way.
  if (!hasPermission("support_calls")) return <Empty icon="lock" title="You don't have access to support calls" hint="A platform admin can add “Support calls” to your role in Team & roles." />;
  return <SupportCallsPage />;
}

function SupportCallsPage() {
  const { subscribe } = useRealtime();
  const { status: myStatus, available, saving, setAvailable, active } = useSupportCall();
  const [params] = useSearchParams();
  const [status, setStatus] = useState("all");
  const [mine, setMine] = useState(false);
  const [q, setQ] = useState(params.get("q") || "");
  const dq = useDebounced(q, 300);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => { setPage(1); }, [status, mine, dq]);

  const stats = useLoad<any>(() => adminApi.supportCallStats().then((r) => r.data.stats), []);
  const list = useLoad<{ calls: Call[]; pagination: any }>(() => adminApi.listSupportCalls({ status: status === "action" ? "missed" : status, needsAction: status === "action" ? true : undefined, mine, q: dq || undefined, page, limit: 15 }).then((r) => r.data), [status, mine, dq, page]);
  const queue = useLoad<{ calls: Call[] }>(() => adminApi.listSupportCalls({ needsAction: true, limit: 8 }).then((r) => r.data), []);
  const refreshAll = () => { list.reload(); stats.reload(); queue.reload(); };

  useEffect(() => {
    const offs = ["support_call:updated", "support_call:missed", "support_call:ended", "support_call:taken", "support_call:incoming", "support_call:team_availability"].map((ev) => subscribe(ev, refreshAll));
    return () => offs.forEach((o) => o());
  }, [subscribe]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = stats.data;
  const hasAgents = !!s && s.agentsOnline > 0;
  const me = {
    available: { dot: "on", label: "Available", title: "You're available for calls", hint: "Calls ring on this dashboard with a sound, on any page." },
    away: { dot: "off", label: "Away", title: "You're away", hint: "You won't ring. If nobody else is available, users see that support is unavailable and are offered chat." },
    busy: { dot: "busy", label: "Busy", title: active ? `On a call with ${active.userName}` : "You're on a call in another tab", hint: active ? "Use the call panel at the bottom-right. Shortcuts: M to mute, Alt+E to end." : "New calls won't ring until it ends." },
    offline: { dot: "off", label: "Offline", title: "Reconnecting…", hint: "You can't receive calls until the dashboard is connected again. Your status is kept." },
  }[myStatus];

  return (
    <div>
      <PageHeader title="Support calls" subtitle="Users ring you from the app; any available agent answers right here in the browser. Keep this dashboard open to receive calls."
        actions={<ExportButton<Call> filename="support-calls" disabled={!list.data || list.data.pagination.total === 0}
          columns={[
            { header: "Started", get: (c) => c.startedAt }, { header: "Caller", get: (c) => c.userName }, { header: "Role", get: (c) => c.userRole }, { header: "Phone", get: (c) => c.user?.phone },
            { header: "Status", get: (c) => c.status }, { header: "Waited (s)", get: (c) => c.waitSeconds }, { header: "Length (s)", get: (c) => c.durationSeconds },
            { header: "Handled by", get: (c) => c.agentName }, { header: "Outcome", get: (c) => (c.disposition ? OUTCOME[c.disposition] : "") }, { header: "Tags", get: (c) => (c.tags || []).join("; ") }, { header: "Notes", get: (c) => c.notes },
          ]}
          fetchPage={(p) => adminApi.listSupportCalls({ status: status === "action" ? "missed" : status, needsAction: status === "action" ? true : undefined, mine, q: dq || undefined, page: p, limit: 100 }).then((r) => ({ rows: r.data.calls as Call[], totalPages: r.data.pagination.totalPages }))} />} />

      {/* ---------------- agent console ---------------- */}
      <section className="console">
        <div className="row" style={{ gap: 16, alignItems: "center", flexWrap: "wrap" }}>
          <div className="row" style={{ gap: 14, flex: "1 1 320px", minWidth: 0 }}>
            <span className={`console-dot ${me.dot}`}><Icon name="phone" size={22} /></span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontFamily: "var(--font-display)", fontWeight: 650, fontSize: 18 }}>{me.title}</div>
              <div className="muted" style={{ fontSize: 13 }}>{me.hint}</div>
            </div>
          </div>
          <label className="row" style={{ gap: 10, padding: "8px 14px", border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface)", cursor: "pointer" }}>
            <Switch checked={available} onChange={setAvailable} disabled={saving || myStatus === "offline"} label="Available for calls" />
            <span data-testid="my-support-status" style={{ fontWeight: 600 }}>{me.label}</span>
          </label>
          <MicTest />
        </div>
        {s && !hasAgents && <div className="row" style={{ gap: 8, marginTop: 14, padding: "9px 12px", borderRadius: 10, background: "var(--crimson-soft)", color: "var(--crimson)", fontSize: 13, fontWeight: 600 }}><Icon name="alert" size={15} />No agent is free right now. Users see this before calling and are offered chat.</div>}
      </section>

      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(6, minmax(0,1fr))", marginBottom: 16 }}>
        {[
          { l: "Agents available", v: s ? s.agentsOnline : undefined, icon: "users", hot: !!s && s.agentsOnline === 0 },
          { l: "Calls today", v: s ? s.today : undefined, icon: "phone" },
          { l: "Answer rate", v: s ? (s.answerRateToday !== null ? `${s.answerRateToday}%` : "—") : undefined, icon: "check" },
          { l: "Missed, unhandled", v: s ? s.missedOpen : undefined, icon: "alert", hot: !!s && s.missedOpen > 0 },
          { l: "Avg wait (30d)", v: s ? fmtDuration(s.avgWaitSeconds) : undefined, icon: "clock" },
          { l: "Avg call length", v: s ? fmtDuration(s.avgDurationSeconds) : undefined, icon: "activity" },
        ].map((k) => (
          <div className="card row" key={k.l} style={{ padding: "12px 14px", gap: 12 }}>
            <span style={{ width: 34, height: 34, borderRadius: 10, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none", background: k.hot ? "var(--crimson-soft)" : "var(--surface-alt)", color: k.hot ? "var(--crimson)" : "var(--text-secondary)" }}><Icon name={k.icon} size={17} /></span>
            <div style={{ minWidth: 0 }}><div className="muted truncate" style={{ fontSize: 12 }}>{k.l}</div><div className="num" style={{ fontFamily: "var(--font-display)", fontSize: 21, fontWeight: 650, color: k.hot ? "var(--crimson)" : undefined, lineHeight: 1.15 }}>{k.v === undefined ? "—" : k.v}</div></div>
          </div>
        ))}
      </div>

      <div className="grid grid-stack" style={{ gridTemplateColumns: "minmax(0,1.6fr) minmax(0,1fr)", gap: 14, marginBottom: 16, alignItems: "start" }}>
        <div className="card">
          <div className="row" style={{ marginBottom: 12 }}><h2 className="card-title" style={{ margin: 0 }}>Calls today, by hour</h2><div className="spacer" />
            <span className="row faint" style={{ gap: 10, fontSize: 12 }}><span className="row" style={{ gap: 5 }}><i className="lg" style={{ background: "var(--success)" }} />Answered</span><span className="row" style={{ gap: 5 }}><i className="lg" style={{ background: "var(--crimson)" }} />Missed</span></span></div>
          <HourChart hourly={s?.hourly} currentHour={s?.currentHour} />
        </div>
        <div className="card card-flush">
          <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)" }}><h2 className="card-title" style={{ margin: 0 }}>Team today</h2></div>
          {!s ? <SkeletonRows rows={3} cols={2} /> : s.agentsToday.length === 0 ? <Empty icon="users" title="No answered calls yet" hint="The leaderboard fills as agents take calls." />
            : s.agentsToday.map((a: any, i: number) => (
              <div key={a.name} className="row" style={{ padding: "11px 18px", gap: 12, borderBottom: i < s.agentsToday.length - 1 ? "1px solid var(--border)" : "none" }}>
                <span className="num faint" style={{ width: 16, fontWeight: 700 }}>{i + 1}</span><Avatar name={a.name} size={30} />
                <div style={{ flex: 1, minWidth: 0 }}><div className="truncate" style={{ fontWeight: 600, fontSize: 13.5 }}>{a.name}</div><div className="faint" style={{ fontSize: 12 }}>{fmtDuration(a.talkSeconds)} talk · {fmtDuration(a.avgWaitSeconds)} avg wait</div></div>
                <span className="badge badge-teal num">{a.calls} call{a.calls === 1 ? "" : "s"}</span>
              </div>
            ))}
        </div>
      </div>

      {/* ---------------- callback queue ---------------- */}
      {queue.data && queue.data.calls.length > 0 && (
        <div className="card card-flush" style={{ marginBottom: 16, borderColor: "color-mix(in srgb, var(--crimson) 35%, var(--border))" }}>
          <div className="row" style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)", gap: 10 }}>
            <span style={{ color: "var(--crimson)" }}><Icon name="alert" size={18} /></span>
            <h2 className="card-title" style={{ margin: 0 }}>Missed calls to follow up</h2>
            <span className="badge badge-coral num">{s?.missedOpen ?? queue.data.calls.length}</span>
            <div className="spacer" />
            {s && s.oldestMissedMinutes > 0 && <span className="faint" style={{ fontSize: 12.5 }}>Oldest waiting {s.oldestMissedMinutes >= 60 ? `${Math.floor(s.oldestMissedMinutes / 60)}h` : `${s.oldestMissedMinutes}m`}</span>}
          </div>
          {queue.data.calls.map((c) => <CallbackRow key={c._id} call={c} onDone={refreshAll} onOpen={() => setOpenId(c._id)} />)}
        </div>
      )}

      <Tabs value={status} onChange={setStatus} items={[
        { key: "all", label: "All calls" }, { key: "action", label: "Needs action", count: s?.missedOpen, hot: true }, { key: "missed", label: "Missed" }, { key: "completed", label: "Completed" },
        { key: "active", label: "Live", count: s?.liveNow }, { key: "cancelled", label: "Hung up" },
      ]} />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Search caller name" width={260} />
        <label className="row" style={{ gap: 8 }}><Switch checked={mine} onChange={setMine} label="Only my calls" /><span className="muted">Only calls I handled</span></label>
        <div className="spacer" />{list.data && <span className="muted num" style={{ fontSize: 13 }}>{list.data.pagination.total.toLocaleString()} call{list.data.pagination.total === 1 ? "" : "s"}</span>}
      </div>

      <div className="card card-flush">
        {list.loading && !list.data ? <SkeletonRows rows={6} cols={6} /> : list.error ? <Empty icon="alert" title="Couldn't load calls" hint={list.error} action={<button className="btn btn-outline" onClick={list.reload}>Try again</button>} />
          : !list.data || list.data.calls.length === 0 ? <Empty icon="phone" title="No calls match" hint="When a user taps “Call support” in the app, the call shows up here." />
          : (
            <>
              <div className="table-wrap"><table>
                <thead><tr><th>Caller</th><th>Status</th><th>Waited</th><th>Length</th><th>Handled by</th><th>Outcome</th><th>When</th></tr></thead>
                <tbody>{list.data.calls.map((c) => (
                  <tr key={c._id} className="clickable" onClick={() => setOpenId(c._id)}>
                    <td><div className="row" style={{ gap: 10 }}><Avatar name={c.userName} src={c.user?.profilePicture} online={c.user?.isOnline} size={32} /><div><div style={{ fontWeight: 600 }}>{c.userName}</div><span className={`badge ${c.userRole === "donor" ? "badge-coral" : "badge-indigo"}`} style={{ fontSize: 10.5 }}>{c.userRole}</span></div></div></td>
                    <td><span className={`badge ${STATUS[c.status]?.cls || "badge-muted"}`}>{STATUS[c.status]?.label || c.status}</span></td>
                    <td className="num muted">{c.answeredAt ? fmtDuration(c.waitSeconds) : "—"}</td>
                    <td className="num muted">{c.durationSeconds ? fmtDuration(c.durationSeconds) : "—"}</td>
                    <td className="muted">{c.agentName || "—"}</td>
                    <td>{c.disposition ? <span className="badge badge-muted">{OUTCOME[c.disposition]}</span> : c.status === "missed" ? <span className="badge badge-amber">Needs action</span> : <span className="faint">—</span>}</td>
                    <td className="muted" style={{ whiteSpace: "nowrap" }}>{timeAgo(c.startedAt)}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              <Pager page={list.data.pagination.currentPage} totalPages={list.data.pagination.totalPages} total={list.data.pagination.total} onPage={setPage} />
            </>
          )}
      </div>
      <CallDrawer id={openId} onClose={() => setOpenId(null)} onChanged={refreshAll} onOpen={setOpenId} />
    </div>
  );
}

/* ------------------------------ mic test ------------------------------ */
function MicTest() {
  const [state, setState] = useState<"idle" | "testing" | "ok" | "blocked" | "silent">("idle");
  const [level, setLevel] = useState(0);
  const stopRef = useRef<(() => void) | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const peak = useRef(0);
  const stop = () => { stopRef.current?.(); stopRef.current = null; streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; setLevel(0); };
  useEffect(() => () => stop(), []);

  const run = async () => {
    stop(); peak.current = 0; setState("testing");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      streamRef.current = stream;
      stopRef.current = startLevelMeter(stream, (l) => { peak.current = Math.max(peak.current, l); setLevel(l); });
      window.setTimeout(() => { setState(peak.current > 0.04 ? "ok" : "silent"); stop(); }, 4000);
    } catch { setState("blocked"); }
  };
  return (
    <div className="row" style={{ gap: 10 }}>
      <button className="btn btn-outline" onClick={run} disabled={state === "testing"}><Icon name="phone" size={15} />{state === "testing" ? "Speak now…" : "Test microphone"}</button>
      {state === "testing" && <div className="meter" role="img" aria-label="Microphone level">{[0, 1, 2, 3, 4, 5, 6, 7].map((n) => <i key={n} style={{ opacity: level * 8 > n ? 1 : 0.18, background: n > 5 ? "var(--crimson)" : n > 3 ? "var(--amber)" : "var(--success)" }} />)}</div>}
      {state === "ok" && <span className="status-dot" style={{ color: "var(--success)", fontSize: 12.5 }}>Mic works</span>}
      {state === "silent" && <span className="status-dot" style={{ color: "var(--amber)", fontSize: 12.5 }}>No sound heard — check the mic</span>}
      {state === "blocked" && <span className="status-dot" style={{ color: "var(--crimson)", fontSize: 12.5 }}>Blocked — allow the microphone in the address bar</span>}
    </div>
  );
}

/* ----------------------------- hourly chart ----------------------------- */
function HourChart({ hourly, currentHour }: { hourly?: { hour: number; answered: number; missed: number }[]; currentHour?: number }) {
  if (!hourly) return <div style={{ height: 150 }} className="skeleton" />;
  const max = Math.max(1, ...hourly.map((h) => h.answered + h.missed));
  const empty = hourly.every((h) => h.answered + h.missed === 0);
  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 150, position: "relative" }} role="img" aria-label="Calls per hour today">
        {empty && <div className="faint" style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13 }}>No calls yet today</div>}
        {hourly.map((h) => {
          const total = h.answered + h.missed;
          return (
            <div key={h.hour} title={`${String(h.hour).padStart(2, "0")}:00 — ${h.answered} answered, ${h.missed} missed`} style={{ flex: 1, height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", opacity: currentHour !== undefined && h.hour > currentHour ? 0.35 : 1 }}>
              {total > 0 && <span className="num faint" style={{ fontSize: 10, textAlign: "center", marginBottom: 2 }}>{total}</span>}
              <div style={{ height: `${(h.missed / max) * 118}px`, background: "var(--crimson)", borderRadius: "4px 4px 0 0", minHeight: h.missed ? 3 : 0 }} />
              <div style={{ height: `${(h.answered / max) * 118}px`, background: "var(--success)", borderRadius: h.missed ? 0 : "4px 4px 0 0", minHeight: h.answered ? 3 : 0 }} />
              <div style={{ height: total === 0 ? 2 : 0, background: "var(--border)", borderRadius: 2 }} />
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 3, marginTop: 6 }}>{hourly.map((h) => <span key={h.hour} className="faint" style={{ flex: 1, textAlign: "center", fontSize: 9.5, fontWeight: currentHour === h.hour ? 800 : 400, color: currentHour === h.hour ? "var(--crimson)" : undefined }}>{h.hour % 3 === 0 ? String(h.hour).padStart(2, "0") : ""}</span>)}</div>
    </div>
  );
}

/* ---------------------------- callback queue row ---------------------------- */
function CallbackRow({ call, onDone, onOpen }: { call: Call; onDone: () => void; onOpen: () => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const mins = Math.floor((Date.now() - new Date(call.startedAt).getTime()) / 60000);
  const late = mins >= 60;
  const act = async (fn: () => Promise<any>, ok: string) => { setBusy(true); try { await fn(); toast.success(ok); onDone(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } };
  return (
    <div className="row" style={{ padding: "12px 18px", gap: 12, borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
      <Avatar name={call.userName} src={call.user?.profilePicture} online={call.user?.isOnline} size={36} />
      <div style={{ flex: "1 1 200px", minWidth: 0, cursor: "pointer" }} onClick={onOpen}>
        <div style={{ fontWeight: 600 }}>{call.userName} <span className={`badge ${call.userRole === "donor" ? "badge-coral" : "badge-indigo"}`} style={{ fontSize: 10.5, marginLeft: 4 }}>{call.userRole}</span></div>
        <div className="faint" style={{ fontSize: 12.5 }}>{call.user?.phone ? `${call.user.phone} · ` : ""}<span style={{ color: late ? "var(--crimson)" : undefined, fontWeight: late ? 700 : 400 }}>missed {timeAgo(call.startedAt)}</span></div>
      </div>
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <button className="btn btn-outline btn-sm" onClick={() => navigate(`/support?user=${call.userId}`)}><Icon name="chat" size={13} />Message</button>
        <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => act(() => adminApi.supportCallCallback(call._id), "They've been notified")}><Icon name="bell" size={13} />Notify</button>
        <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act(() => adminApi.updateSupportCall(call._id, { disposition: "resolved" }), "Marked as handled")}><Icon name="check" size={13} />Handled</button>
      </div>
    </div>
  );
}

/* --------------------------------- drawer --------------------------------- */
function CallDrawer({ id, onClose, onChanged, onOpen }: { id: string | null; onClose: () => void; onChanged: () => void; onOpen: (id: string) => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const detail = useLoad<any>(() => (id ? adminApi.getSupportCall(id).then((r) => r.data) : Promise.resolve(null)), [id]);
  const [notes, setNotes] = useState("");
  const [disposition, setDisposition] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setNotes(detail.data?.call?.notes || ""); setDisposition(detail.data?.call?.disposition || ""); setTags(detail.data?.call?.tags || []); }, [detail.data]);
  if (!id) return null;
  const c: Call | undefined = detail.data?.call; const u = detail.data?.user; const history: Call[] = detail.data?.history || [];

  const save = async () => { setBusy(true); try { await adminApi.updateSupportCall(id, { notes, disposition, tags }); toast.success("Saved"); detail.reload(); onChanged(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } };
  const callback = async () => { setBusy(true); try { await adminApi.supportCallCallback(id); toast.success("They've been notified"); detail.reload(); onChanged(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } };
  const timeline: { icon: string; text: string; at?: string }[] = c ? [
    { icon: "phone", text: "Call started ringing", at: c.startedAt },
    ...(c.answeredAt ? [{ icon: "check", text: `Answered by ${c.agentName || "an agent"} after ${fmtDuration(c.waitSeconds)}`, at: c.answeredAt }] : []),
    ...(c.endedAt ? [{ icon: "power", text: `${END_REASON[c.endReason || ""] || "Ended"}${c.durationSeconds ? ` · ${fmtDuration(c.durationSeconds)} talk time` : ""}`, at: c.endedAt }] : []),
  ] : [];

  return (
    <Drawer open title={c ? c.userName : "Call"} subtitle={c ? `${STATUS[c.status]?.label || c.status} · ${fmtDate(c.startedAt, true)}` : undefined} onClose={onClose}>
      {detail.loading && !c ? <SkeletonRows rows={5} cols={2} /> : !c ? <Empty icon="alert" title="Couldn't load this call" hint={detail.error} /> : (
        <div style={{ display: "grid", gap: 18 }}>
          <div className="row" style={{ gap: 12 }}>
            <Avatar name={c.userName} src={u?.profilePicture} online={u?.isOnline} size={48} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 16 }}>{c.userName}</div>
              <div className="muted" style={{ fontSize: 13 }}>{u?.phone && <span><Icon name="phone" size={12} /> {u.phone}  </span>}{u?.email && <span><Icon name="mail" size={12} /> {u.email}</span>}</div>
            </div>
          </div>
          <div className="grid" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 10 }}>
            {[["Waited", c.answeredAt ? fmtDuration(c.waitSeconds) : "—"], ["Length", c.durationSeconds ? fmtDuration(c.durationSeconds) : "—"], ["Handled by", c.agentName || "—"]].map(([k, v]) => (
              <div key={k} style={{ background: "var(--surface-alt)", borderRadius: 10, padding: "10px 12px" }}><div className="faint" style={{ fontSize: 11.5 }}>{k}</div><div style={{ fontWeight: 600 }}>{v}</div></div>
            ))}
          </div>
          {!u && <div className="faint" style={{ fontSize: 13 }}>This person deleted their account and can't be contacted.</div>}
          {u && <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <Link to={`/users?open=${c.userId}`} className="btn btn-outline btn-sm"><Icon name="user" size={14} />Profile</Link>
            <button className="btn btn-outline btn-sm" onClick={() => navigate(`/support?user=${c.userId}`)}><Icon name="chat" size={14} />Message</button>
            {c.status === "missed" && <button className="btn btn-primary btn-sm" disabled={busy} onClick={callback}><Icon name="bell" size={14} />Tell them we'll help</button>}
          </div>}

          <div>
            <div className="muted" style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>Timeline</div>
            <div style={{ display: "grid", gap: 10, borderLeft: "2px solid var(--border)", marginLeft: 8, paddingLeft: 16 }}>
              {timeline.map((t, i) => <div key={i} style={{ position: "relative" }}><span style={{ position: "absolute", left: -26, top: 0, width: 20, height: 20, borderRadius: 10, background: "var(--surface)", border: "2px solid var(--border)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--text-secondary)" }}><Icon name={t.icon} size={10} /></span><div style={{ fontSize: 13.5 }}>{t.text}</div>{t.at && <div className="faint" style={{ fontSize: 12 }}>{fmtDate(t.at, true)}</div>}</div>)}
            </div>
          </div>

          <div className="field"><label>Outcome</label>
            <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
              <button className={`qchip ${disposition === "" ? "on" : ""}`} onClick={() => setDisposition("")}>Not logged</button>
              {Object.entries(OUTCOME).map(([k, v]) => <button key={k} className={`qchip ${disposition === k ? "on" : ""}`} onClick={() => setDisposition(k)}>{v}</button>)}
            </div>
          </div>
          <div className="field"><label>Topic</label>
            <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
              {["donation", "request", "account", "bug", "feedback", "urgent-case"].map((t) => <button key={t} className={`qchip ${tags.includes(t) ? "on" : ""}`} onClick={() => setTags((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]))}>{t}</button>)}
            </div>
          </div>
          <div className="field"><label>Notes</label><textarea className="textarea" rows={5} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          <div><button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button></div>

          <div>
            <div className="muted" style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>Previous calls from {c.userName}{detail.data?.historyTotal > history.length ? ` (${detail.data.historyTotal} total)` : ""}</div>
            {history.length === 0 ? <div className="faint" style={{ fontSize: 13 }}>This is their first call.</div> : (
              <div style={{ display: "grid", gap: 6 }}>
                {history.map((h: any) => (
                  <button key={h._id} className="row" onClick={() => onOpen(h._id)} style={{ gap: 10, padding: "9px 12px", background: "var(--surface-alt)", borderRadius: 10, border: "none", cursor: "pointer", textAlign: "left", color: "inherit" }}>
                    <span className={`badge ${STATUS[h.status]?.cls || "badge-muted"}`}>{STATUS[h.status]?.label || h.status}</span>
                    <span className="muted" style={{ fontSize: 13, flex: 1 }}>{fmtDate(h.startedAt, true)}{h.durationSeconds ? ` · ${fmtDuration(h.durationSeconds)}` : ""}</span>
                    {h.disposition && <span className="faint" style={{ fontSize: 12 }}>{OUTCOME[h.disposition]}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}
