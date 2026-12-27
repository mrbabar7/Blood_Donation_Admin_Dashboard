import React, { useLayoutEffect } from "react";
import { Navigate, NavLink, Outlet } from "react-router-dom";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useRealtime } from "../context/RealtimeContext";
import { preloadRoute } from "../lazyPages";
import { BLOOD_BANKS } from "../nav";

/** Everything about blood banks, with a menu of its own. */
export default function BloodBanksArea() {
  const { hasPermission } = useAdminAuth();
  const { live } = useRealtime();
  // Dialogs are drawn outside this element, and take the look of the area from here.
  useLayoutEffect(() => {
    document.documentElement.dataset.area = "blood-banks";
    return () => { delete document.documentElement.dataset.area; };
  }, []);
  return (
    <div className="bb">
      <nav className="bb-nav" aria-label="Blood Banks">
        <h2>Blood Banks</h2>
        {BLOOD_BANKS.filter((i) => !i.perm || hasPermission(i.perm)).map((i) => {
          const count = i.badge && live ? live[i.badge] : 0;
          return (
            <NavLink key={i.to} to={i.to} end={i.to === "/blood-banks"} onMouseEnter={() => preloadRoute(i.to)} onFocus={() => preloadRoute(i.to)}>
              {i.label}{count > 0 && <span>{count}</span>}
            </NavLink>
          );
        })}
      </nav>
      <div className="bb-page"><Outlet /></div>
    </div>
  );
}

/** The first page of the area. Someone who only reviews has no Overview. */
export function BloodBanksHome({ children }: { children: React.ReactElement }) {
  const { hasPermission } = useAdminAuth();
  return hasPermission("monitor_organizations") ? children : <Navigate to="/blood-banks/applications" replace />;
}
