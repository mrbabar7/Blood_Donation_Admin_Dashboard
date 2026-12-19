import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useNotifications, AdminNotification } from "../context/NotificationsContext";
import { useRealtime } from "../context/RealtimeContext";
import { Empty, PageHeader, Pager, Segmented, SkeletonRows, Switch, Tabs, useLoad } from "../ui/kit";
import { useToast } from "../ui/overlays";
import Icon from "../ui/Icon";
import { errMsg, timeAgo } from "../ui/format";

const SEV_COLOR: Record<string, string> = { info: "var(--indigo)", success: "var(--success)", warning: "var(--amber)", critical: "var(--crimson)" };
const CAT_ICON: Record<string, string> = { support: "chat", verification: "shieldcheck", requests: "heart", reviews: "star", community: "heart", safety: "flag", security: "lock", users: "users", calls: "phone", system: "settings" };

export default function Notifications() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "prefs" ? "prefs" : "feed";
  return (
    <div>
      <PageHeader title="Notifications" subtitle="Everything that needed the team's attention, saved so nothing is lost when the tab is closed. Choose which alerts you want, and how." />
      <Tabs<"feed" | "prefs"> value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} items={[{ key: "feed", label: "Feed", icon: "bell" }, { key: "prefs", label: "Preferences", icon: "settings" }]} />
      {tab === "feed" ? <Feed /> : <Prefs />}
    </div>
  );
}

/* --------------------------------- Feed --------------------------------- */
function Feed() {
  const navigate = useNavigate();
  const toast = useToast();
  const { markRead, markAllRead, refresh: refreshBell } = useNotifications();
  const { connected } = useRealtime();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const list = useLoad<{ notifications: AdminNotification[]; unread: number; pagination: { totalPages: number; total: number } }>(
    () => adminApi.listNotifications({ filter, category: category || undefined, page, limit: 20 }).then((r) => r.data), [filter, category, page]);
  const prefs = useLoad<{ categories: { key: string; label: string }[] }>(() => adminApi.getNotificationPrefs().then((r) => r.data.preferences), []);
  useEffect(() => { setPage(1); }, [filter, category]);
  // New notifications arrive live; keep this page in step.
  const { subscribe } = useRealtime();
  useEffect(() => subscribe("admin:notification", () => list.reload()), [subscribe]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = async (n: AdminNotification) => { if (!n.read) { await markRead(n._id); list.reload(); } if (n.link) navigate(n.link); };
  const dismiss = async (n: AdminNotification) => { try { await adminApi.dismissNotification(n._id); list.reload(); refreshBell(); } catch (e) { toast.error(errMsg(e)); } };
  const clear = async () => { try { const r = await adminApi.clearReadNotifications(); toast.success(`Cleared ${r.data.cleared} read notification${r.data.cleared === 1 ? "" : "s"}`); list.reload(); refreshBell(); } catch (e) { toast.error(errMsg(e)); } };

  return (
    <div>
      <div className="toolbar">
        <Segmented<"all" | "unread"> value={filter} onChange={setFilter} items={[{ key: "all", label: "All" }, { key: "unread", label: `Unread${list.data && list.data.unread ? ` (${list.data.unread})` : ""}` }]} />
        <select className="select" style={{ width: 200, height: 34 }} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {(prefs.data?.categories || []).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <div className="spacer" />
        <span className="row hide-sm" style={{ gap: 7, fontSize: 12.5, color: "var(--text-secondary)" }}><span className={`pulse-dot ${connected ? "" : "off"}`} />{connected ? "Live" : "Offline"}</span>
        <button className="btn btn-outline" disabled={!list.data?.unread} onClick={async () => { await markAllRead(); list.reload(); }}><Icon name="checks" size={16} />Mark all read</button>
        <button className="btn btn-outline" onClick={clear}><Icon name="trash" size={16} />Clear read</button>
      </div>
      <div className="card card-flush">
        {list.loading && !list.data ? <SkeletonRows rows={6} cols={2} />
          : list.error ? <Empty icon="alert" title="Couldn't load notifications" hint={list.error} action={<button className="btn btn-outline" onClick={list.reload}>Try again</button>} />
          : !list.data || list.data.notifications.length === 0 ? <Empty icon="bell" title={filter === "unread" ? "You're all caught up" : "No notifications yet"} hint="New organisations, flagged chats, reviews and privacy requests will show up here." />
          : (
            <>
              {list.data.notifications.map((n) => (
                <div key={n._id} className="row" style={{ padding: "14px 18px", gap: 14, alignItems: "flex-start", borderBottom: "1px solid var(--border)", background: n.read ? "transparent" : "color-mix(in srgb, var(--indigo) 5%, transparent)", cursor: n.link ? "pointer" : "default" }} onClick={() => open(n)}>
                  <span style={{ width: 34, height: 34, borderRadius: 10, background: "var(--surface-alt)", color: SEV_COLOR[n.severity], display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Icon name={CAT_ICON[n.category] || "bell"} size={17} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: n.read ? 500 : 700 }}>{n.title}{!n.read && <span className="dot" style={{ marginLeft: 8, background: "var(--crimson)" }} />}</div>
                    {n.message && <div className="muted" style={{ fontSize: 13 }}>{n.message}</div>}
                    <div className="faint" style={{ fontSize: 12, marginTop: 3 }}>{timeAgo(n.createdAt)} · {n.category}</div>
                  </div>
                  {n.link && <span className="faint" style={{ alignSelf: "center" }}><Icon name="chevright" size={16} /></span>}
                  <button className="btn btn-ghost btn-icon btn-sm" aria-label="Dismiss" onClick={(e) => { e.stopPropagation(); dismiss(n); }}><Icon name="x" size={15} /></button>
                </div>
              ))}
              <Pager page={page} totalPages={list.data.pagination.totalPages} total={list.data.pagination.total} onPage={setPage} />
            </>
          )}
      </div>
    </div>
  );
}

/* ------------------------------ Preferences ------------------------------ */
function Prefs() {
  const toast = useToast();
  const { reloadPrefs } = useNotifications();
  const load = useLoad<any>(() => adminApi.getNotificationPrefs().then((r) => r.data.preferences), []);
  const [saving, setSaving] = useState("");
  const [perm, setPerm] = useState<string>(typeof Notification !== "undefined" ? Notification.permission : "unsupported");

  const save = async (payload: Record<string, any>, key: string) => {
    setSaving(key);
    try { await adminApi.updateNotificationPrefs(payload); load.reload(); reloadPrefs(); } catch (e) { toast.error(errMsg(e)); } finally { setSaving(""); }
  };
  const setDesktop = async (on: boolean) => {
    if (on && typeof Notification !== "undefined" && Notification.permission !== "granted") {
      const r = await Notification.requestPermission(); setPerm(r);
      if (r !== "granted") { toast.error("Your browser blocked desktop notifications. Allow them in the site settings first."); return; }
    }
    save({ desktop: on }, "desktop");
  };

  if (load.loading && !load.data) return <div className="card"><SkeletonRows rows={6} cols={3} /></div>;
  if (!load.data) return <div className="card"><Empty icon="alert" title="Couldn't load preferences" hint={load.error} /></div>;
  const p = load.data;

  return (
    <div style={{ display: "grid", gap: 16, maxWidth: 860 }}>
      <div className="card">
        <h2 className="card-title" style={{ marginBottom: 10 }}>On this device</h2>
        <div className="row" style={{ marginBottom: 12 }}><Switch checked={p.sound} onChange={(v) => save({ sound: v }, "sound")} disabled={saving === "sound"} label="Sound" /><div><div>Play a sound</div><div className="faint" style={{ fontSize: 12.5 }}>A short chime when a new notification arrives while the dashboard is open.</div></div></div>
        <div className="row"><Switch checked={p.desktop && perm === "granted"} onChange={setDesktop} disabled={saving === "desktop" || perm === "unsupported"} label="Desktop notifications" /><div><div>Desktop notifications</div><div className="faint" style={{ fontSize: 12.5 }}>{perm === "unsupported" ? "Not supported by this browser." : "A system pop-up when the dashboard tab is in the background."}</div></div></div>
      </div>

      <div className="card card-flush">
        <div style={{ padding: "16px 18px 6px" }}>
          <h2 className="card-title" style={{ marginBottom: 4 }}>What you want to hear about</h2>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Only categories your role can access are listed. <strong>In-app</strong> controls the bell, toasts and sound. <strong>Email</strong> sends you a message at your admin address (needs email set up in the Email center, and is limited so it never floods your inbox).</p>
        </div>
        <div className="table-wrap"><table>
          <thead><tr><th>Category</th><th style={{ width: 110 }}>In-app</th><th style={{ width: 130 }}>Email</th></tr></thead>
          <tbody>{p.categories.map((c: any) => (
            <tr key={c.key}>
              <td style={{ fontWeight: 600 }}>{c.label}</td>
              <td><Switch checked={c.inApp} onChange={(v) => save({ categories: { [c.key]: { inApp: v } } }, `in-${c.key}`)} disabled={saving === `in-${c.key}`} label={`${c.label} in-app`} /></td>
              <td><div className="row" style={{ gap: 8 }}><Switch checked={c.email} onChange={(v) => save({ categories: { [c.key]: { email: v } } }, `em-${c.key}`)} disabled={saving === `em-${c.key}`} label={`${c.label} email`} />{c.emailIsDefault && <span className="faint" style={{ fontSize: 11.5 }}>default</span>}</div></td>
            </tr>
          ))}</tbody>
        </table></div>
      </div>
    </div>
  );
}
