import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { coalesce } from "../ui/schedule";
import { io, Socket } from "socket.io-client";
import { API_URL, getAdminToken } from "../api/client";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "./AdminAuthContext";

export type LiveCounts = {
  onlineUsers: number; onlineDonors: number; openChats: number; unreadChats: number;
  pendingVerification: number; pendingBloodBanks: number; pendingOthers: number; openFlags: number; missedCalls: number; liveCalls: number; waitingRequests: number; staleRequests: number; newUsersToday: number;
  maintenanceMode: boolean; at: string;
};

type Handler = (payload: any) => void;

const Ctx = createContext<{
  connected: boolean;
  live: LiveCounts | null;
  refreshLive: () => void;
  subscribe: (event: string, handler: Handler) => () => void;
  emit: (event: string, payload?: any) => void;
  // Emit with an acknowledgement callback (used by call accept).
  emitAck: (event: string, payload?: any) => Promise<any>;
  canTakeCalls: boolean;
  // The support call this page is showing, so a reconnection can pick it up again.
  liveCallId: React.MutableRefObject<string | null>;
}>({ connected: false, live: null, refreshLive: () => {}, subscribe: () => () => {}, emit: () => {}, emitAck: async () => null, canTakeCalls: false, liveCallId: { current: null } });

export const useRealtime = () => useContext(Ctx);

const POLL_MS = 20000;

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { admin } = useAdminAuth();
  const [connected, setConnected] = useState(false);
  const [live, setLive] = useState<LiveCounts | null>(null);
  const [canTakeCalls, setCanTakeCalls] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const liveCallId = useRef<string | null>(null);
  // Available for support calls, as the server last said.
  const onDuty = useRef(false);
  const handlers = useRef<Map<string, Set<Handler>>>(new Map());

  // Every trigger (the 20 s poll, socket events, page actions) funnels through one coalescer: a burst of events
  // becomes a single request, and never more than one every 2 s per tab. (The server also shares one computed
  // answer between all admins for a few seconds.)
  const refreshLive = useMemo(() => coalesce(() => adminApi.live().then((res) => setLive(res.data.live)).catch(() => { /* keep last good value */ }), 2000), []);
  useEffect(() => () => refreshLive.cancel(), [refreshLive]);

  const subscribe = useCallback((event: string, handler: Handler) => {
    let set = handlers.current.get(event);
    if (!set) { set = new Set(); handlers.current.set(event, set); }
    set.add(handler);
    return () => { handlers.current.get(event)?.delete(handler); };
  }, []);

  const emit = useCallback((event: string, payload?: any) => { socketRef.current?.emit(event, payload); }, []);
  const emitAck = useCallback((event: string, payload?: any) => new Promise<any>((resolve) => {
    const sock = socketRef.current;
    if (!sock) { resolve(null); return; }
    const t = window.setTimeout(() => resolve(null), 8000);
    sock.emit(event, payload, (res: any) => { window.clearTimeout(t); resolve(res); });
  }), []);

  // Socket lifecycle: connect once an admin is signed in, authenticate with the admin JWT.
  useEffect(() => {
    if (!admin) return;
    // The server rejects any live connection that does not authenticate in the
    // handshake. The admin JWT is read on every (re)connect, so a re-login is
    // picked up without reloading the page.
    const socket = io(API_URL, {
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelayMax: 8000,
      auth: (cb: (data: object) => void) => cb({ adminToken: getAdminToken() || "" }),
    });
    socketRef.current = socket;

    const join = () => { const t = getAdminToken(); if (t) socket.emit("admin_join", t, { answersPing: true, callId: liveCallId.current }); };
    socket.on("connect", join);
    socket.on("admin_joined", (info: any) => { setConnected(true); setCanTakeCalls(!!info?.canTakeCalls); onDuty.current = !!info?.canTakeCalls && !!info?.available; });
    // Our own support status, sent whenever it changes on the server.
    socket.on("support_call:status", (p: any) => { setCanTakeCalls(!!p?.canTakeCalls); onDuty.current = !!p?.canTakeCalls && !!p?.available; });
    // The server checks that this page really responds before it counts us as available.
    socket.on("support_call:ping", (reply: any) => { if (typeof reply === "function") reply(); });
    socket.on("disconnect", () => setConnected(false));
    // A handshake the server refused is not retried automatically by
    // socket.io. Retry after a pause only if we still hold a token (a dead
    // session is handled by the REST client, which signs the admin out).
    let retryTimer: number | undefined;
    socket.on("connect_error", () => {
      setConnected(false);
      if (socket.active) return; // transport error: socket.io is already retrying
      window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(() => { if (getAdminToken() && !socket.connected) socket.connect(); }, 10000);
    });
    // The server ends the socket when the admin token expires: reconnect with the current token.
    socket.on("session_expired", () => { window.setTimeout(() => { if (getAdminToken()) socket.connect(); }, 1000); });

    const events = [
      "admin_joined", "support_call:status", "support_call:team_availability",
      "support:new_message", "support:read", "support:conversation_updated", "support:note", "support:typing",
      "chat:flag", "chat:auto_muted", "admin:notification", "admin:data",
      "support_call:incoming", "support_call:taken", "support_call:updated", "support_call:missed", "support_call:ended", "support_call:offer", "support_call:ice", "support_call:answer",
    ];
    events.forEach((ev) => {
      socket.on(ev, (payload: any) => {
        handlers.current.get(ev)?.forEach((h) => h(payload));
        // "typing" events fire per keystroke and never change any counter, so they must not trigger a refresh.
        if (/typing/i.test(ev)) return;
        if (ev.startsWith("support") || ev.startsWith("chat:") || ev === "admin:notification" || ev === "admin:data") refreshLive();
      });
    });

    return () => {
      window.clearTimeout(retryTimer);
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [admin, refreshLive]);

  // Counters: poll, and refresh whenever the tab becomes visible again.
  useEffect(() => {
    if (!admin) return;
    refreshLive();
    // A hidden tab stops polling, and so reaches the idle lock. Someone available for support calls is
    // waiting on duty: their tab keeps going, or they would be signed out before a call could ring.
    const id = window.setInterval(() => { if (document.visibilityState === "visible" || onDuty.current) refreshLive(); }, POLL_MS);
    const onVis = () => { if (document.visibilityState === "visible") refreshLive(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [admin, refreshLive]);

  // Unread support chats in the browser tab title.
  useEffect(() => {
    const base = "Blood Donation · Admin";
    document.title = live && live.unreadChats > 0 ? `(${live.unreadChats}) ${base}` : base;
  }, [live?.unreadChats]);

  return <Ctx.Provider value={{ connected, live, refreshLive, subscribe, emit, emitAck, canTakeCalls, liveCallId }}>{children}</Ctx.Provider>;
}
