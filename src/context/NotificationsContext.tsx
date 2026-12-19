import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "./AdminAuthContext";
import { useRealtime } from "./RealtimeContext";
import { useToast } from "../ui/overlays";

export type AdminNotification = {
  _id: string; type: string; category: string; severity: "info" | "success" | "warning" | "critical";
  title: string; message: string; link: string; createdAt: string; read: boolean; meta?: Record<string, any>;
};
export type NotificationPrefs = {
  sound: boolean; desktop: boolean;
  categories: { key: string; label: string; inApp: boolean; email: boolean; emailIsDefault: boolean }[];
};

type Ctx = {
  items: AdminNotification[];
  unread: number;
  prefs: NotificationPrefs | null;
  refresh: () => void;
  reloadPrefs: () => void;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  dismiss: (id: string) => Promise<void>;
};

const NotificationsCtx = createContext<Ctx>({
  items: [], unread: 0, prefs: null, refresh: () => {}, reloadPrefs: () => {},
  markRead: async () => {}, markAllRead: async () => {}, dismiss: async () => {},
});
export const useNotifications = () => useContext(NotificationsCtx);

// A short two-tone chime generated with the Web Audio API (no audio file needed).
function chime() {
  try {
    const AC = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext | undefined;
    if (!AC) return;
    const ctx = new AC();
    const play = (freq: number, at: number) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = "sine"; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.28);
      o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + 0.3);
    };
    play(880, 0); play(1175, 0.14);
    window.setTimeout(() => ctx.close().catch(() => {}), 700);
  } catch { /* autoplay blocked — ignore */ }
}

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { admin } = useAdminAuth();
  const { subscribe } = useRealtime();
  const toast = useToast();
  const [items, setItems] = useState<AdminNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const prefsRef = useRef<NotificationPrefs | null>(null);
  prefsRef.current = prefs;

  const refresh = useCallback(() => {
    adminApi.listNotifications({ limit: 15 }).then((r) => { setItems(r.data.notifications); setUnread(r.data.unread); }).catch(() => {});
  }, []);
  const reloadPrefs = useCallback(() => {
    adminApi.getNotificationPrefs().then((r) => setPrefs(r.data.preferences)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!admin) { setItems([]); setUnread(0); setPrefs(null); return; }
    refresh(); reloadPrefs();
  }, [admin, refresh, reloadPrefs]);

  // Live: a new notification arrives over the socket.
  useEffect(() => {
    return subscribe("admin:notification", (n: AdminNotification) => {
      const p = prefsRef.current;
      const cat = p?.categories.find((c) => c.key === n.category);
      if (cat && !cat.inApp) return; // this admin muted the category
      setItems((prev) => (prev.some((x) => x._id === n._id) ? prev : [{ ...n, read: false }, ...prev].slice(0, 15)));
      setUnread((u) => u + 1);
      const text = n.title;
      if (n.severity === "critical") toast.error(text); else if (n.severity === "warning") toast.info(text); else toast.info(text);
      if (!p || p.sound) chime();
      if (p?.desktop && document.visibilityState !== "visible" && "Notification" in window && Notification.permission === "granted") {
        try { new Notification(n.title, { body: n.message, tag: n._id }); } catch { /* ignore */ }
      }
    });
  }, [subscribe, toast]);

  const markRead = useCallback(async (id: string) => {
    setItems((prev) => prev.map((x) => (x._id === id ? { ...x, read: true } : x)));
    setUnread((u) => Math.max(0, u - (items.find((x) => x._id === id && !x.read) ? 1 : 0)));
    try { await adminApi.markNotificationRead(id); } catch { refresh(); }
  }, [items, refresh]);
  const markAllRead = useCallback(async () => {
    setItems((prev) => prev.map((x) => ({ ...x, read: true }))); setUnread(0);
    try { await adminApi.markAllNotificationsRead(); } catch { refresh(); }
  }, [refresh]);
  const dismiss = useCallback(async (id: string) => {
    setItems((prev) => prev.filter((x) => x._id !== id));
    try { await adminApi.dismissNotification(id); } finally { refresh(); }
  }, [refresh]);

  return <NotificationsCtx.Provider value={{ items, unread, prefs, refresh, reloadPrefs, markRead, markAllRead, dismiss }}>{children}</NotificationsCtx.Provider>;
}
