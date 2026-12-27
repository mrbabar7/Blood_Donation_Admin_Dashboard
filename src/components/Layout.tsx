import React, { Suspense, useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import Sidebar from "./Sidebar";
import CommandPalette from "./CommandPalette";
import NotificationBell from "./NotificationBell";
import PageFallback from "./PageFallback";
import ErrorBoundary from "./ErrorBoundary";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useRealtime } from "../context/RealtimeContext";
import { useTheme } from "../context/ThemeContext";
import Icon from "../ui/Icon";
import { Avatar } from "../ui/kit";
import { useToast } from "../ui/overlays";
import { roleLabel } from "../ui/format";

const COLLAPSE_KEY = "bd_admin_sidebar_collapsed";

function useOutsideClose(ref: React.RefObject<HTMLElement>, onClose: () => void, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [ref, onClose, active]);
}

export default function Layout() {
  const { admin, logout } = useAdminAuth();
  const { live, connected, subscribe } = useRealtime();
  const { theme, toggle } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; } });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useOutsideClose(menuRef, () => setMenuOpen(false), menuOpen);

  useEffect(() => { try { localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0"); } catch { /* ignore */ } }, [collapsed]);
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);

  // ⌘K / Ctrl+K opens search from anywhere.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPaletteOpen(true); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // Heads-up toast when a user writes in and staff aren't already looking at the inbox.
  useEffect(() => {
    return subscribe("support:new_message", (p: any) => {
      if (p?.message?.senderType !== "user") return;
      if (window.location.pathname.startsWith("/support")) return;
      toast.info(`New support message from ${p.userName || "a user"}`);
    });
  }, [subscribe, toast]);

  const alerts: { icon: string; text: string; to: string; hot?: boolean }[] = [];
  if (live) {
    if (live.staleRequests > 0) alerts.push({ icon: "alert", text: `${live.staleRequests} blood request${live.staleRequests > 1 ? "s" : ""} unanswered past the alert window`, to: "/requests", hot: true });
    if (live.unreadChats > 0) alerts.push({ icon: "chat", text: `${live.unreadChats} support chat${live.unreadChats > 1 ? "s" : ""} waiting for a reply`, to: "/support", hot: true });
    if (live.pendingBloodBanks > 0) alerts.push({ icon: "drop", text: `${live.pendingBloodBanks} blood bank application${live.pendingBloodBanks > 1 ? "s" : ""} to review`, to: "/blood-banks/applications" });
    if (live.pendingOthers > 0) alerts.push({ icon: "shieldcheck", text: `${live.pendingOthers} ambulance or hospital application${live.pendingOthers > 1 ? "s" : ""} to review`, to: "/organization-applications" });
    if (live.maintenanceMode) alerts.push({ icon: "wrench", text: "Maintenance mode is ON — the app is paused for users", to: "/app-control", hot: true });
  }

  return (
    <div className="shell">
      <Sidebar collapsed={collapsed} open={mobileOpen} onNavigate={() => setMobileOpen(false)} />
      {mobileOpen && <div className="scrim" onClick={() => setMobileOpen(false)} />}

      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        <header className="topbar">
          <button className="btn btn-ghost btn-icon mobile-only" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Icon name="menu" /></button>
          <button className="btn btn-ghost btn-icon hide-sm" onClick={() => setCollapsed((c) => !c)} aria-label="Toggle sidebar"><Icon name="panel" /></button>

          <button className="btn btn-outline" onClick={() => setPaletteOpen(true)} style={{ width: 340, maxWidth: "46vw", justifyContent: "flex-start", color: "var(--text-faint)", fontWeight: 500 }}>
            <Icon name="search" size={16} />
            <span className="truncate" style={{ flex: 1, textAlign: "left" }}>Search users, jump to a page…</span>
            <kbd className="hide-sm">Ctrl K</kbd>
          </button>

          <div className="spacer" />

          <span className="row hide-sm" style={{ gap: 7, fontSize: 12.5, color: "var(--text-secondary)" }} title={connected ? "Live updates are on" : "Reconnecting to live updates"}>
            <span className={`pulse-dot ${connected ? "" : "off"}`} />
            {connected ? "Live" : "Offline"}
          </span>

          <button className="btn btn-ghost btn-icon" onClick={toggle} aria-label="Switch theme"><Icon name={theme === "dark" ? "sun" : "moon"} /></button>

          <NotificationBell alerts={alerts} />

          <div ref={menuRef} style={{ position: "relative" }}>
            <button onClick={() => setMenuOpen((o) => !o)} style={{ background: "none", border: "none", cursor: "pointer", padding: 0 }} aria-label="Account menu"><Avatar name={admin?.name} size={34} /></button>
            {menuOpen && (
              <div className="card card-flush" style={{ position: "absolute", right: 0, top: 44, width: 240, zIndex: 40, boxShadow: "var(--shadow-pop)" }}>
                <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--border)" }}>
                  <div style={{ fontWeight: 600 }}>{admin?.name}</div>
                  <div className="muted truncate" style={{ fontSize: 12.5 }}>{admin?.email}</div>
                  <div className="faint" style={{ fontSize: 12 }}>{roleLabel(admin?.role)}</div>
                </div>
                <div style={{ padding: 6 }}>
                  <button className="btn btn-ghost" style={{ width: "100%", justifyContent: "flex-start" }} onClick={() => { setMenuOpen(false); navigate("/security"); }}><Icon name="lock" size={16} />Security & 2FA</button>
                  <button className="btn btn-ghost" style={{ width: "100%", justifyContent: "flex-start" }} onClick={logout}><Icon name="logout" size={16} />Sign out</button>
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="main-scroll scrollbar-thin" id="main">
          <ErrorBoundary resetKey={location.pathname}><Suspense fallback={<PageFallback />}><Outlet /></Suspense></ErrorBoundary>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
