import React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { preloadRoute } from "../lazyPages";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useRealtime } from "../context/RealtimeContext";
import { NAV, mayOpen } from "../nav";
import Icon from "../ui/Icon";
import { Avatar } from "../ui/kit";
import { roleLabel } from "../ui/format";

export default function Sidebar({ collapsed, open, onNavigate }: { collapsed: boolean; open: boolean; onNavigate: () => void }) {
  const { admin, hasPermission } = useAdminAuth();
  const { live } = useRealtime();
  const { pathname, search } = useLocation();
  // Items such as "/content?tab=reviews" share a path with their siblings, so match the tab as well.
  const DEDICATED_TABS = ["reviews", "heroes", "popups"];
  const isActiveItem = (to: string, routerActive: boolean) => {
    const [path, query] = to.split("?");
    if (path !== "/content") return routerActive;
    if (pathname !== "/content") return false;
    const tab = new URLSearchParams(search).get("tab") || "";
    const itemTab = query ? new URLSearchParams(query).get("tab") : null;
    return itemTab ? tab === itemTab : !DEDICATED_TABS.includes(tab);
  };

  return (
    <aside className={`sidebar ${collapsed ? "collapsed" : ""} ${open ? "open" : ""}`} aria-label="Main navigation">
      <div className="row" style={{ padding: "18px 16px 10px", gap: 11, minHeight: 66 }}>
        <span className="brand-mark">
          <Icon name="drop" size={19} stroke={2} />
        </span>
        <div className="brand-name" style={{ minWidth: 0 }}>
          <div style={{ fontFamily: "var(--font-display)", fontWeight: 600, color: "var(--side-text-strong)", fontSize: 15.5, lineHeight: 1.1 }}>Blood Donation</div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,.45)" }}>Admin console</div>
        </div>
      </div>

      <nav className="side-scroll">
        {NAV.map((g) => {
          const items = g.items.filter((i) => mayOpen(i, hasPermission));
          if (items.length === 0) return null;
          return (
            <div className="side-group" key={g.title}>
              <div className="side-group-title">{g.title}</div>
              {items.map((item) => {
                const count = item.badge && live ? live[item.badge] : 0;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onMouseEnter={() => preloadRoute(item.to)}
                    onFocus={() => preloadRoute(item.to)}
                    onTouchStart={() => preloadRoute(item.to)}
                    end={item.to === "/" || item.to === "/seo"}
                    className={({ isActive }) => `side-link ${isActiveItem(item.to, isActive) ? "active" : ""}`}
                    title={collapsed ? item.label : undefined}
                    onClick={onNavigate}
                  >
                    <Icon name={item.icon} size={18} />
                    <span className="lbl">{item.label}</span>
                    {count > 0 && <span className="pill">{count > 99 ? "99+" : count}</span>}
                  </NavLink>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="row" style={{ padding: 12, borderTop: "1px solid var(--side-border)", gap: 10 }}>
        <Avatar name={admin?.name} size={34} />
        <div className="who" style={{ minWidth: 0 }}>
          <div className="truncate" style={{ color: "var(--side-text-strong)", fontWeight: 600, fontSize: 13 }}>{admin?.name}</div>
          <div className="truncate" style={{ fontSize: 12, color: "rgba(255,255,255,.45)" }}>{roleLabel(admin?.role)}</div>
        </div>
      </div>
    </aside>
  );
}
