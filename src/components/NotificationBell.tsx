import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useNotifications } from "../context/NotificationsContext";
import Icon from "../ui/Icon";
import { timeAgo } from "../ui/format";

export type BellAlert = { icon: string; text: string; to: string; hot?: boolean };

const SEV_COLOR: Record<string, string> = { info: "var(--indigo)", success: "var(--success)", warning: "var(--amber)", critical: "var(--crimson)" };
const CAT_ICON: Record<string, string> = { support: "chat", verification: "shieldcheck", requests: "heart", reviews: "star", community: "heart", safety: "flag", security: "lock", users: "users", calls: "phone", system: "settings" };

// The top-bar bell: the persistent notification feed (what happened) plus the live
// "needs attention" counters (what is still waiting) in one dropdown.
export default function NotificationBell({ alerts }: { alerts: BellAlert[] }) {
  const navigate = useNavigate();
  const { items, unread, markRead, markAllRead, dismiss } = useNotifications();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"feed" | "attention">("feed");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  const total = unread + alerts.length;
  const go = (to: string) => { setOpen(false); navigate(to); };

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button className="btn btn-ghost btn-icon" onClick={() => setOpen((o) => !o)} aria-label={`Notifications${total ? `, ${total} new` : ""}`} style={{ position: "relative" }}>
        <Icon name="bell" />
        {total > 0 && <span style={{ position: "absolute", top: 5, right: 5, minWidth: 16, height: 16, borderRadius: 8, background: "var(--crimson)", color: "#fff", fontSize: 10.5, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px" }}>{total > 99 ? "99+" : total}</span>}
      </button>
      {open && (
        <div className="card card-flush" style={{ position: "absolute", right: 0, top: 44, width: 380, maxWidth: "92vw", zIndex: 40, boxShadow: "var(--shadow-pop)" }}>
          <div className="row" style={{ padding: "8px 10px 0", gap: 4, borderBottom: "1px solid var(--border)" }}>
            <button className={`tab ${tab === "feed" ? "active" : ""}`} onClick={() => setTab("feed")}>Notifications{unread > 0 && <span className="count hot">{unread}</span>}</button>
            <button className={`tab ${tab === "attention" ? "active" : ""}`} onClick={() => setTab("attention")}>Needs attention{alerts.length > 0 && <span className="count">{alerts.length}</span>}</button>
          </div>

          {tab === "feed" ? (
            <>
              <div style={{ maxHeight: 380, overflowY: "auto" }} className="scrollbar-thin">
                {items.length === 0 ? <div className="muted" style={{ padding: 24, textAlign: "center" }}>No notifications yet.</div> : items.map((n) => (
                  <div key={n._id} className="row" style={{ padding: "11px 14px", gap: 10, alignItems: "flex-start", borderBottom: "1px solid var(--border)", background: n.read ? "transparent" : "color-mix(in srgb, var(--indigo) 6%, transparent)", cursor: n.link ? "pointer" : "default" }}
                    onClick={() => { markRead(n._id); if (n.link) go(n.link); }}>
                    <span style={{ color: SEV_COLOR[n.severity] || "var(--text-secondary)", marginTop: 2, flex: "none" }}><Icon name={CAT_ICON[n.category] || "bell"} size={17} /></span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: n.read ? 500 : 700 }}>{n.title}</div>
                      {n.message && <div className="muted truncate" style={{ fontSize: 12.5 }}>{n.message}</div>}
                      <div className="faint" style={{ fontSize: 11.5, marginTop: 2 }}>{timeAgo(n.createdAt)}</div>
                    </div>
                    <button className="btn btn-ghost btn-icon btn-sm" aria-label="Dismiss" onClick={(e) => { e.stopPropagation(); dismiss(n._id); }}><Icon name="x" size={14} /></button>
                  </div>
                ))}
              </div>
              <div className="row" style={{ padding: "8px 12px", justifyContent: "space-between" }}>
                <button className="btn btn-ghost btn-sm" disabled={unread === 0} onClick={markAllRead}><Icon name="checks" size={14} />Mark all read</button>
                <button className="btn btn-ghost btn-sm" onClick={() => go("/notifications")}>See all &amp; preferences<Icon name="chevright" size={14} /></button>
              </div>
            </>
          ) : alerts.length === 0 ? (
            <div className="muted" style={{ padding: 24, textAlign: "center" }}>All clear right now.</div>
          ) : alerts.map((a, i) => (
            <div key={i} className="row" style={{ padding: "12px 16px", cursor: "pointer", borderBottom: i < alerts.length - 1 ? "1px solid var(--border)" : "none", alignItems: "flex-start" }} onClick={() => go(a.to)}>
              <span style={{ color: a.hot ? "var(--crimson)" : "var(--text-secondary)", marginTop: 2 }}><Icon name={a.icon} size={17} /></span>
              <span style={{ fontSize: 13.5 }}>{a.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
