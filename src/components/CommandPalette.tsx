import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BLOOD_BANKS, NAV, mayOpen } from "../nav";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import Icon from "../ui/Icon";
import { Avatar, useDebounced } from "../ui/kit";

type UserHit = { _id: string; name: string; email?: string; phone?: string; role: string; profilePicture?: string };
type Row = { key: string; group: string; label: string; sub?: string; icon?: string; user?: UserHit; run: () => void };

export default function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { hasPermission } = useAdminAuth();
  const [q, setQ] = useState("");
  const [users, setUsers] = useState<UserHit[]>([]);
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dq = useDebounced(q.trim(), 250);

  useEffect(() => { if (open) { setQ(""); setUsers([]); setIdx(0); setTimeout(() => inputRef.current?.focus(), 20); } }, [open]);

  useEffect(() => {
    if (!open || dq.length < 2 || !hasPermission("view_donors_requests")) { setUsers([]); return; }
    let cancelled = false;
    adminApi.listUsers({ q: dq, limit: 5 }).then((r) => { if (!cancelled) setUsers(r.data.users || []); }).catch(() => { if (!cancelled) setUsers([]); });
    return () => { cancelled = true; };
  }, [dq, open, hasPermission]);

  const rows: Row[] = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const pages: Row[] = [];
    [...NAV, { title: "Blood Banks", items: BLOOD_BANKS.slice(1) }].forEach((g) => g.items.forEach((i) => {
      if (!mayOpen(i, hasPermission)) return;
      const hay = `${i.label} ${g.title} ${i.keywords || ""}`.toLowerCase();
      if (!needle || hay.includes(needle)) pages.push({ key: i.to, group: "Go to", label: i.label, sub: g.title, icon: i.icon, run: () => navigate(i.to) });
    }));
    const people: Row[] = users.map((u) => ({
      key: `u-${u._id}`, group: "Users", label: u.name, sub: `${u.role} · ${u.email || u.phone || ""}`, user: u,
      run: () => navigate(`/users?open=${u._id}`),
    }));
    return [...people, ...pages].slice(0, 12);
  }, [q, users, hasPermission, navigate]);

  useEffect(() => { setIdx(0); }, [q, users.length]);

  if (!open) return null;

  const go = (r?: Row) => { if (!r) return; onClose(); r.run(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(rows.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); go(rows[idx]); }
    else if (e.key === "Escape") onClose();
  };

  let lastGroup = "";
  return (
    <div className="overlay" style={{ alignItems: "flex-start" }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cmdk" role="dialog" aria-label="Search">
        <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Jump to a page, or search users by name, email or phone…" />
        <div className="cmdk-list scrollbar-thin">
          {rows.length === 0 && <div className="muted" style={{ padding: 18, textAlign: "center" }}>No matches</div>}
          {rows.map((r, i) => {
            const header = r.group !== lastGroup ? <div className="cmdk-group">{r.group}</div> : null;
            lastGroup = r.group;
            return (
              <React.Fragment key={r.key}>
                {header}
                <div className={`cmdk-item ${i === idx ? "on" : ""}`} onMouseEnter={() => setIdx(i)} onClick={() => go(r)}>
                  {r.user ? <Avatar name={r.user.name} src={r.user.profilePicture} size={26} /> : <Icon name={r.icon || "chevright"} size={17} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="truncate" style={{ fontWeight: 600 }}>{r.label}</div>
                    {r.sub && <div className="truncate faint" style={{ fontSize: 12, textTransform: r.user ? "capitalize" : undefined }}>{r.sub}</div>}
                  </div>
                  {i === idx && <kbd>Enter</kbd>}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
