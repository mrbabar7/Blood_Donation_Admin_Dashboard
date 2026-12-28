import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useRealtime } from "./RealtimeContext";
import { useAdminAuth } from "./AdminAuthContext";
import Icon from "../ui/Icon";
import { Avatar } from "../ui/kit";
import { Modal, useToast } from "../ui/overlays";
import { errMsg, timeAgo } from "../ui/format";
import { useShortcuts } from "../ui/useShortcuts";
import { QUALITY_COLOR, QUALITY_LABEL, Quality, rateQuality, readCallStats, startLevelMeter } from "../ui/audio";

// In-app support calls, answered right here in the browser (WebRTC audio).
// A global provider so an incoming call rings on ANY page, not just the Calls screen.

type Incoming = { callId: string; userId: string; userName: string; userRole: string; startedAt: string };
type Active = { callId: string; userId: string; userName: string; userRole: string; /** When the audio connected: the call is timed from here. */ connectedAt: number | null; state: "connecting" | "connected" | "reconnecting" };
type WrapUp = { callId: string; userId: string; userName: string; seconds: number; notes: string };
type CallerCtx = { user: any; donor: any; calls: { total: number; missed: number; last: any }; chat: any };

/** What the server counts this agent as. Busy comes from the call itself and can't be set by hand. */
export type SupportStatus = "available" | "away" | "busy" | "offline";

const Ctx = createContext<{ status: SupportStatus; available: boolean; saving: boolean; setAvailable: (v: boolean) => void; active: Active | null; incomingCount: number }>({
  status: "offline", available: false, saving: false, setAvailable: () => {}, active: null, incomingCount: 0,
});
export const useSupportCall = () => useContext(Ctx);

const RING_SECONDS = 60;
const secondsOf = (a: Active, now: number) => (a.connectedAt ? Math.max(0, Math.round((now - a.connectedAt) / 1000)) : 0);

export function SupportCallProvider({ children }: { children: React.ReactNode }) {
  const { admin, hasPermission } = useAdminAuth();
  const { connected, subscribe, emit, emitAck, canTakeCalls, liveCallId } = useRealtime();
  const toast = useToast();

  // Kept by the server on the account: this page shows it and asks for changes, but never decides it.
  const [available, setAvailableState] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverCallId, setServerCallId] = useState<string | null>(null);
  const declined = useRef<Set<string>>(new Set());
  const [incoming, setIncoming] = useState<Incoming[]>([]);
  const [active, setActive] = useState<Active | null>(null);
  const [wrapUp, setWrapUp] = useState<WrapUp | null>(null);
  const [muted, setMuted] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [minimized, setMinimized] = useState(false);
  const [notes, setNotes] = useState("");
  const [noteState, setNoteState] = useState<"idle" | "saving" | "saved">("idle");
  const [quality, setQuality] = useState<Quality>("unknown");
  const [level, setLevel] = useState(0);
  const [callers, setCallers] = useState<Record<string, CallerCtx | null>>({});
  const callerAsked = useRef<Set<string>>(new Set());
  const stopMeter = useRef<(() => void) | null>(null);
  const notesRef = useRef("");
  notesRef.current = notes;

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingIce = useRef<RTCIceCandidateInit[]>([]);
  const activeRef = useRef<Active | null>(null);
  activeRef.current = active;
  liveCallId.current = active?.callId ?? null;
  const ctxRef = useRef<AudioContext | null>(null);

  const allowed = !!admin && hasPermission("support_calls") && canTakeCalls;
  const status: SupportStatus = !connected ? "offline" : !allowed ? "away" : active || serverCallId ? "busy" : available ? "available" : "away";

  // ---------- tick (timers) ----------
  useEffect(() => {
    if (incoming.length === 0 && !active) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [incoming.length, active]);

  // ---------- ringtone ----------
  useEffect(() => {
    if (incoming.length === 0 || active) return;
    let stopped = false;
    const beep = () => {
      try {
        if (!ctxRef.current) ctxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
        const ctx = ctxRef.current!;
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        [0, 0.28].forEach((offset) => {
          const o = ctx.createOscillator(); const g = ctx.createGain();
          o.type = "sine"; o.frequency.value = 880;
          g.gain.setValueAtTime(0.0001, ctx.currentTime + offset);
          g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + offset + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + 0.22);
          o.connect(g); g.connect(ctx.destination);
          o.start(ctx.currentTime + offset); o.stop(ctx.currentTime + offset + 0.25);
        });
      } catch { /* audio blocked until the page has had a click — the visual alert still shows */ }
    };
    beep();
    const id = window.setInterval(() => { if (!stopped) beep(); }, 2200);
    const original = document.title;
    const flash = window.setInterval(() => { document.title = document.title.startsWith("📞") ? original : `📞 Incoming call · ${incoming[0]?.userName}`; }, 1000);
    return () => { stopped = true; window.clearInterval(id); window.clearInterval(flash); document.title = original; };
  }, [incoming.length, active]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- helpers ----------
  const cleanupMedia = useCallback(() => {
    try { pcRef.current?.close(); } catch { /* already closed */ }
    pcRef.current = null;
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    pendingIce.current = [];
    if (audioRef.current) audioRef.current.srcObject = null;
    stopMeter.current?.(); stopMeter.current = null;
    setMuted(false); setLevel(0); setQuality("unknown"); setMinimized(false);
  }, []);

  const finish = useCallback((a: Active) => {
    cleanupMedia();
    setActive(null);
    setWrapUp({ callId: a.callId, userId: a.userId, userName: a.userName, seconds: secondsOf(a, Date.now()), notes: notesRef.current });
    setNotes("");
  }, [cleanupMedia]);

  // ---------- accept / decline / end ----------
  const accept = async (c: Incoming) => {
    if (activeRef.current) { toast.error("Finish your current call first."); return; }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    } catch {
      toast.error("Microphone blocked. Allow microphone access in the browser address bar, then accept again.");
      return;
    }
    try {
      localRef.current = stream;
      stopMeter.current = startLevelMeter(stream, setLevel);
      setNotes(""); setNoteState("idle");
      let iceServers: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];
      try { const r = await adminApi.supportCallIce(); if (Array.isArray(r.data.iceServers) && r.data.iceServers.length) iceServers = r.data.iceServers; } catch { /* fall back to public STUN */ }

      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      pc.onicecandidate = (e) => { if (e.candidate) emit("support_call:ice", { callId: c.callId, candidate: e.candidate.toJSON() }); };
      pc.ontrack = (e) => { if (audioRef.current) { audioRef.current.srcObject = e.streams[0]; audioRef.current.play().catch(() => {}); } };
      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        setActive((a) => (a && a.callId === c.callId ? { ...a, connectedAt: a.connectedAt ?? (st === "connected" ? Date.now() : null), state: st === "connected" ? "connected" : st === "disconnected" ? "reconnecting" : a.state } : a));
        if (st === "failed") toast.error("The audio connection failed. Ask the caller to try again.");
      };

      const res = await emitAck("support_call:accept", { callId: c.callId });
      if (!res || !res.ok) {
        cleanupMedia();
        setIncoming((l) => l.filter((x) => x.callId !== c.callId));
        toast.error(res?.message || "This call is no longer available.");
        return;
      }
      setIncoming([]);
      setActive({ callId: c.callId, userId: c.userId, userName: c.userName, userRole: c.userRole, connectedAt: null, state: "connecting" });
    } catch (e) {
      cleanupMedia();
      toast.error(errMsg(e, "Couldn't start the call."));
    }
  };

  const decline = (callId: string) => { declined.current.add(callId); setIncoming((l) => l.filter((x) => x.callId !== callId)); };

  const endCall = () => {
    const a = activeRef.current;
    if (!a) return;
    emit("support_call:end", { callId: a.callId });
    finish(a);
  };

  const toggleMute = () => {
    const track = localRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMuted(!track.enabled);
  };

  const setAvailable = async (v: boolean) => {
    if (!connected || saving) return;
    setSaving(true);
    const res = await emitAck("support_call:set_available", { available: v });
    setSaving(false);
    if (!res?.ok) { toast.error("Your status wasn't changed. Please try again."); return; }
    setAvailableState(res.available);
    if (!res.available) setIncoming([]);
  };

  // Our status as the server has it: when the page connects or reconnects, and on every change,
  // including one made in another tab.
  useEffect(() => {
    const offs = [
      subscribe("admin_joined", (p: any) => {
        setAvailableState(!!p?.available);
        setServerCallId(p?.callId ?? null);
        const a = activeRef.current;
        if (a && a.callId !== p?.callId) {
          toast.info("The call ended while the dashboard was disconnected.");
          finish(a);
        }
      }),
      subscribe("support_call:status", (p: any) => { setAvailableState(!!p?.available); setServerCallId(p?.callId ?? null); }),
    ];
    return () => offs.forEach((o) => o());
  }, [subscribe, finish, toast]);

  // Offline, ringing calls may have ended without us hearing. The server rings again after we reconnect.
  useEffect(() => { if (!connected) setIncoming([]); }, [connected]);

  // ---------- realtime events ----------
  useEffect(() => {
    if (!allowed) return;
    const offs = [
      subscribe("support_call:incoming", (p: Incoming) => {
        if (declined.current.has(p.callId)) return;
        setIncoming((l) => (l.some((x) => x.callId === p.callId) ? l : [...l, p]));
      }),
      subscribe("support_call:taken", (p: any) => {
        setIncoming((l) => l.filter((x) => x.callId !== p.callId));
      }),
      subscribe("support_call:missed", (p: any) => { setIncoming((l) => l.filter((x) => x.callId !== p.callId)); }),
      subscribe("support_call:updated", (p: any) => { if (p.status && p.status !== "ringing") setIncoming((l) => l.filter((x) => x.callId !== p.callId)); }),
      subscribe("support_call:ended", (p: any) => {
        setIncoming((l) => l.filter((x) => x.callId !== p.callId));
        const a = activeRef.current;
        if (a && a.callId === p.callId) {
          toast.info(p.endedBy === "user" ? `${a.userName} ended the call` : "Call ended");
          finish(a);
        }
      }),
      // The caller (app) sends the offer after we accept; we answer it.
      subscribe("support_call:offer", async (p: any) => {
        const a = activeRef.current; const pc = pcRef.current;
        if (!a || !pc || a.callId !== p.callId) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
          for (const cand of pendingIce.current) { try { await pc.addIceCandidate(cand); } catch { /* stale candidate */ } }
          pendingIce.current = [];
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          emit("support_call:answer", { callId: p.callId, sdp: pc.localDescription });
        } catch (e) { toast.error(errMsg(e, "Couldn't connect the audio.")); }
      }),
      subscribe("support_call:ice", async (p: any) => {
        const a = activeRef.current; const pc = pcRef.current;
        if (!a || !pc || a.callId !== p.callId || !p.candidate) return;
        if (pc.remoteDescription) { try { await pc.addIceCandidate(p.candidate); } catch { /* ignore */ } }
        else pendingIce.current.push(p.candidate);
      }),
    ];
    return () => offs.forEach((o) => o());
  }, [allowed, subscribe, emit, finish, toast]);

  // Leaving/refreshing mid-call: tell the server so the caller isn't left hanging.
  useEffect(() => {
    const h = () => { const a = activeRef.current; if (a) emit("support_call:end", { callId: a.callId }); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [emit]);

  useEffect(() => () => cleanupMedia(), [cleanupMedia]);

  // ---------- caller context (who is calling, how often, open chat) ----------
  useEffect(() => {
    if (!allowed) return;
    const ids = [...incoming.map((c) => c.userId), ...(active ? [active.userId] : [])];
    ids.forEach((id) => {
      if (!id || callerAsked.current.has(id)) return;
      callerAsked.current.add(id);
      adminApi.supportCallerContext(id).then((r) => setCallers((m) => ({ ...m, [id]: r.data }))).catch(() => setCallers((m) => ({ ...m, [id]: null })));
    });
  }, [allowed, incoming, active]);

  // ---------- live notes: saved to the call record as the agent types ----------
  const savedNotes = useRef("");
  useEffect(() => {
    if (!active) { savedNotes.current = ""; return; }
    if (notes === savedNotes.current) return;
    setNoteState("saving");
    const t = window.setTimeout(async () => {
      try { await adminApi.updateSupportCall(active.callId, { notes }); savedNotes.current = notes; setNoteState("saved"); } catch { setNoteState("idle"); }
    }, 1200);
    return () => window.clearTimeout(t);
  }, [notes, active]);

  // ---------- connection quality, every 3 s while connected ----------
  useEffect(() => {
    if (!active || active.state === "connecting") return;
    const id = window.setInterval(async () => { if (pcRef.current) setQuality(rateQuality(await readCallStats(pcRef.current))); }, 3000);
    return () => window.clearInterval(id);
  }, [active]);

  // ---------- tab title while on a call ----------
  useEffect(() => {
    if (!active) return;
    const original = document.title;
    const secs = secondsOf(active, now);
    document.title = `📞 ${active.userName} · ${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
    return () => { document.title = original; };
  }, [active, now]);

  // ---------- shortcuts: M = mute, Alt+E = end ----------
  useShortcuts({ m: () => toggleMute(), "alt+e": () => endCall() }, !!active);

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  return (
    <Ctx.Provider value={{ status, available, saving, setAvailable, active, incomingCount: incoming.length }}>
      {children}
      <audio ref={audioRef} autoPlay playsInline />

      {allowed && (incoming.length > 0 || active) && (
        <div style={{ position: "fixed", right: 18, bottom: 18, zIndex: 110, display: "grid", gap: 12, width: minimized && active ? 330 : 380, maxWidth: "calc(100vw - 36px)" }}>
          {!active && incoming.map((c, i) => {
            const left = Math.max(0, RING_SECONDS - Math.round((now - new Date(c.startedAt).getTime()) / 1000));
            const ctx = callers[c.userId];
            return (
              <div key={c.callId} className="card call-card ringing" style={{ padding: 0, overflow: "hidden", boxShadow: "var(--shadow-pop)", borderColor: "var(--crimson)" }} role="alertdialog" aria-label="Incoming support call">
                <div style={{ height: 4, background: "var(--surface-hover)" }}><div style={{ height: "100%", width: `${(left / RING_SECONDS) * 100}%`, background: "var(--brand-grad)", transition: "width 1s linear" }} /></div>
                <div style={{ padding: 16 }}>
                  <div className="row" style={{ gap: 8, color: "var(--crimson)", fontWeight: 700, fontSize: 12.5 }}>
                    <span className="pulse-dot" style={{ background: "var(--crimson)" }} />INCOMING SUPPORT CALL{incoming.length > 1 ? ` · ${i + 1} of ${incoming.length}` : ""}
                    <span className="spacer" /><span className="num">{left}s</span>
                  </div>
                  <div className="row" style={{ gap: 12, margin: "12px 0 10px" }}>
                    <Avatar name={c.userName} size={48} src={ctx?.user?.profilePicture} />
                    <div style={{ minWidth: 0 }}>
                      <div className="truncate" style={{ fontWeight: 600, fontSize: 16 }}>{c.userName}</div>
                      <div className="row" style={{ gap: 6, marginTop: 3 }}>
                        <span className={`badge ${c.userRole === "donor" ? "badge-coral" : "badge-indigo"}`}>{c.userRole}</span>
                        {ctx?.donor?.bloodType && <span className="blood" style={{ transform: "scale(.85)", transformOrigin: "left" }}>{ctx.donor.bloodType}</span>}
                      </div>
                    </div>
                  </div>
                  <CallerInfo ctx={ctx} />
                  <div className="row" style={{ gap: 10, marginTop: 14 }}>
                    <button className="btn btn-outline" style={{ flex: 1 }} onClick={() => decline(c.callId)}><Icon name="x" size={16} />Decline</button>
                    <button className="btn btn-primary" style={{ flex: 1, background: "var(--success)", boxShadow: "0 6px 18px -6px rgba(31,157,107,.6)" }} onClick={() => accept(c)}><Icon name="phone" size={16} />Answer</button>
                  </div>
                </div>
              </div>
            );
          })}

          {active && (() => {
            const secs = secondsOf(active, now);
            const connected = active.state === "connected";
            const ctx = callers[active.userId];
            const stateLabel = connected ? "ON CALL" : active.state === "reconnecting" ? "RECONNECTING…" : "CONNECTING…";
            if (minimized) {
              return (
                <div className="card row" style={{ padding: "10px 12px", gap: 10, boxShadow: "var(--shadow-pop)" }}>
                  <span className={`pulse-dot ${connected ? "" : "off"}`} />
                  <div style={{ flex: 1, minWidth: 0 }}><div className="truncate" style={{ fontWeight: 600, fontSize: 13.5 }}>{active.userName}</div><div className="num faint" style={{ fontSize: 12 }}>{fmt(secs)}</div></div>
                  <button className="btn btn-outline btn-icon btn-sm" onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"}><Icon name={muted ? "eyeoff" : "phone"} size={15} /></button>
                  <button className="btn btn-danger-solid btn-icon btn-sm" onClick={endCall} aria-label="End call"><Icon name="power" size={15} /></button>
                  <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setMinimized(false)} aria-label="Expand call panel"><Icon name="chevup" size={15} /></button>
                </div>
              );
            }
            return (
              <div className="card call-card" style={{ padding: 16, boxShadow: "var(--shadow-pop)" }}>
                <div className="row" style={{ gap: 8, fontSize: 12.5, fontWeight: 700, color: connected ? "var(--success)" : "var(--amber)" }}>
                  <span className={`pulse-dot ${connected ? "" : "off"}`} />{stateLabel}
                  <span className="spacer" /><span className="num" style={{ fontSize: 15 }}>{fmt(secs)}</span>
                  <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setMinimized(true)} aria-label="Minimise call panel"><Icon name="chevdown" size={15} /></button>
                </div>
                <div className="row" style={{ gap: 12, margin: "12px 0 10px" }}>
                  <Avatar name={active.userName} size={44} src={ctx?.user?.profilePicture} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="truncate" style={{ fontWeight: 600, fontSize: 16 }}>{active.userName}</div>
                    <div className="row" style={{ gap: 10, marginTop: 2 }}>
                      <Link to={`/users?open=${active.userId}`} style={{ fontSize: 12.5, color: "var(--crimson)", fontWeight: 600 }}>Profile</Link>
                      <Link to={`/support?user=${active.userId}`} style={{ fontSize: 12.5, color: "var(--crimson)", fontWeight: 600 }}>Open chat</Link>
                    </div>
                  </div>
                </div>
                <div className="row" style={{ gap: 12, padding: "8px 10px", background: "var(--surface-alt)", borderRadius: 10, marginBottom: 10 }}>
                  <span className="status-dot" style={{ color: QUALITY_COLOR[connected ? quality : "unknown"], fontSize: 12 }}>{connected ? QUALITY_LABEL[quality] : "Connecting audio…"}</span>
                  <span className="spacer" />
                  <span className="faint" style={{ fontSize: 11.5 }}>{muted ? "Muted" : "Your mic"}</span>
                  <div className="meter" aria-label="Microphone level" role="img">{[0, 1, 2, 3, 4, 5, 6, 7].map((n) => <i key={n} style={{ opacity: !muted && level * 8 > n ? 1 : 0.18, background: n > 5 ? "var(--crimson)" : n > 3 ? "var(--amber)" : "var(--success)" }} />)}</div>
                </div>
                <CallerInfo ctx={ctx} compact />
                <div className="field" style={{ margin: "10px 0 12px" }}>
                  <label className="row" style={{ justifyContent: "space-between" }}><span>Call notes</span><span className="faint" style={{ fontWeight: 400, fontSize: 11.5 }}>{noteState === "saving" ? "Saving…" : noteState === "saved" ? "Saved ✓" : "Saved as you type"}</span></label>
                  <textarea className="textarea" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What do they need? Anything to follow up on…" />
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <button className="btn btn-outline" style={{ flex: 1 }} onClick={toggleMute} title="Shortcut: M"><Icon name={muted ? "eyeoff" : "phone"} size={16} />{muted ? "Unmute" : "Mute"}</button>
                  <button className="btn btn-danger-solid" style={{ flex: 1 }} onClick={endCall} title="Shortcut: Alt + E"><Icon name="power" size={16} />End call</button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      <WrapUpModal data={wrapUp} onClose={() => setWrapUp(null)} />
    </Ctx.Provider>
  );
}

function CallerInfo({ ctx, compact }: { ctx: CallerCtx | null | undefined; compact?: boolean }) {
  if (ctx === undefined) return <div className="faint" style={{ fontSize: 12.5 }}>Loading caller details…</div>;
  if (ctx === null) return null;
  const rows: { icon: string; text: React.ReactNode }[] = [];
  if (ctx.user?.phone) rows.push({ icon: "phone", text: ctx.user.phone });
  if (ctx.donor?.district) rows.push({ icon: "pin", text: [ctx.donor.district, ctx.donor.province].filter(Boolean).join(", ") });
  rows.push({ icon: "history", text: ctx.calls.total <= 1 ? "First call to support" : `${ctx.calls.total} calls to support${ctx.calls.missed ? ` · ${ctx.calls.missed} missed` : ""}` });
  if (ctx.calls.last?.notes && !compact) rows.push({ icon: "note", text: <span>Last call: “{String(ctx.calls.last.notes).slice(0, 90)}”</span> });
  if (ctx.chat) rows.push({ icon: "chat", text: <span>Chat {ctx.chat.status === "open" ? "open" : "resolved"}{ctx.chat.lastMessagePreview ? <> · “{String(ctx.chat.lastMessagePreview).slice(0, 60)}”</> : null}{ctx.chat.lastMessageAt ? <span className="faint"> · {timeAgo(ctx.chat.lastMessageAt)}</span> : null}</span> });
  return (
    <div style={{ display: "grid", gap: 5 }}>
      {rows.map((r, i) => <div key={i} className="row" style={{ gap: 8, fontSize: 12.5, alignItems: "flex-start" }}><span style={{ color: "var(--text-faint)", marginTop: 1 }}><Icon name={r.icon} size={13} /></span><span className="muted" style={{ minWidth: 0 }}>{r.text}</span></div>)}
    </div>
  );
}

const OUTCOMES: { key: string; label: string; icon: string }[] = [
  { key: "resolved", label: "Resolved", icon: "check" }, { key: "follow_up", label: "Needs follow-up", icon: "clock" }, { key: "escalated", label: "Escalated", icon: "alert" },
  { key: "no_issue", label: "No issue / wrong number", icon: "ban" }, { key: "other", label: "Other", icon: "note" },
];
const CALL_TAGS = ["donation", "request", "account", "bug", "feedback", "urgent-case"];

function WrapUpModal({ data, onClose }: { data: WrapUp | null; onClose: () => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [notes, setNotes] = useState("");
  const [disposition, setDisposition] = useState("resolved");
  const [tags, setTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (data) { setNotes(data.notes || ""); setDisposition("resolved"); setTags([]); } }, [data]);
  const save = async (thenMessage = false) => {
    if (!data) return;
    setSaving(true);
    try {
      await adminApi.updateSupportCall(data.callId, { notes, disposition, tags });
      toast.success("Call logged"); onClose();
      if (thenMessage && data.userId) navigate(`/support?user=${data.userId}`);
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };
  return (
    <Modal open={!!data} title="Call wrap-up" onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Skip</button>{data?.userId && <button className="btn btn-outline" disabled={saving} onClick={() => save(true)}><Icon name="chat" size={15} />Save &amp; message them</button>}<button className="btn btn-primary" disabled={saving} onClick={() => save(false)}>Save</button></>}>
      {data && (
        <div style={{ display: "grid", gap: 14 }}>
          <p className="muted" style={{ margin: 0 }}>Call with <strong>{data.userName}</strong> · {Math.floor(data.seconds / 60)}m {data.seconds % 60}s</p>
          <div className="field"><label>Outcome</label>
            <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
              {OUTCOMES.map((o) => <button key={o.key} className={`qchip ${disposition === o.key ? "on" : ""}`} onClick={() => setDisposition(o.key)}><Icon name={o.icon} size={13} />{o.label}</button>)}
            </div>
          </div>
          <div className="field"><label>Topic <span className="faint" style={{ fontWeight: 400 }}>(optional)</span></label>
            <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
              {CALL_TAGS.map((t) => <button key={t} className={`qchip ${tags.includes(t) ? "on" : ""}`} onClick={() => setTags((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]))}>{t}</button>)}
            </div>
          </div>
          <div className="field"><label>Notes</label><textarea className="textarea" rows={4} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What did they need? What did you tell them?" /></div>
        </div>
      )}
    </Modal>
  );
}
