import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import ExportButton from "../ui/ExportButton";
import { useLiveRefresh } from "../context/useLiveRefresh";
import { useAdminAuth } from "../context/AdminAuthContext";
import { Avatar, BloodTag, Empty, PageHeader, Pager, SearchInput, Segmented, SkeletonRows, Stat, Tabs, useDebounced, useLoad } from "../ui/kit";
import { Drawer, Modal, useConfirm, useToast } from "../ui/overlays";
import Icon from "../ui/Icon";
import { errMsg, fmtDate, timeAgo } from "../ui/format";

type UserRow = {
  _id: string; name: string; email?: string; phone?: string; profilePicture?: string; role: "donor" | "seeker";
  isOnline?: boolean; isBanned?: boolean; isVerified?: boolean; lastSeen?: string; createdAt: string;
  donor?: { bloodType?: string; district?: string; isSuspended?: boolean } | null;
};

function StatusBadges({ u }: { u: UserRow }) {
  return (
    <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
      {u.isBanned ? <span className="badge badge-coral"><Icon name="ban" size={12} />Banned</span>
        : u.isOnline ? <span className="badge badge-success"><span className="dot" />Online</span>
        : <span className="badge badge-muted">Offline</span>}
      {u.isVerified === false && <span className="badge badge-amber">Unverified</span>}
    </span>
  );
}

export default function Users() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 300);
  const openId = params.get("open");

  useEffect(() => { setPage(1); }, [dq, role, status, sort]);

  const summary = useLoad<any>(() => adminApi.usersSummary().then((r) => r.data.summary), []);
  const list = useLoad<{ users: UserRow[]; pagination: { currentPage: number; totalPages: number; total: number } }>(
    () => adminApi.listUsers({ q: dq || undefined, role, status, sort, page, limit: 20 }).then((r) => r.data),
    [dq, role, status, sort, page]
  );

  const s = summary.data;
  const closeDrawer = () => { const n = new URLSearchParams(params); n.delete("open"); setParams(n, { replace: true }); };
  const refresh = () => { list.reload(); summary.reload(); };
  useLiveRefresh("users", refresh, { ops: ["created"] });

  return (
    <div>
      <PageHeader title="Users" subtitle="Every account on the platform — seekers and donors. Open anyone to message, notify, sign out or suspend them." />

      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(6, minmax(0,1fr))", marginBottom: 16 }}>
        <Stat label="Total accounts" value={s ? s.total.toLocaleString() : "—"} />
        <Stat label="Donors" value={s ? s.donors.toLocaleString() : "—"} />
        <Stat label="Seekers" value={s ? s.seekers.toLocaleString() : "—"} />
        <Stat label="Online now" value={s ? s.online.toLocaleString() : "—"} tone="ok" />
        <Stat label="New this week" value={s ? s.newWeek.toLocaleString() : "—"} hint={s ? `${s.newToday} today` : undefined} />
        <Stat label="Banned" value={s ? s.banned.toLocaleString() : "—"} tone={s && s.banned > 0 ? "hot" : undefined} />
      </div>

      <div className="toolbar">
        <ExportButton<UserRow> filename="users" disabled={!list.data || list.data.pagination.total === 0}
          columns={[
            { header: "User ID", get: (u) => u._id }, { header: "Name", get: (u) => u.name }, { header: "Email", get: (u) => u.email }, { header: "Phone", get: (u) => u.phone },
            { header: "Role", get: (u) => u.role }, { header: "Blood group", get: (u) => u.donor?.bloodType }, { header: "District", get: (u) => u.donor?.district },
            { header: "Verified", get: (u) => (u.isVerified ? "yes" : "no") }, { header: "Banned", get: (u) => (u.isBanned ? "yes" : "no") }, { header: "Joined", get: (u) => u.createdAt }, { header: "Last seen", get: (u) => u.lastSeen },
          ]}
          fetchPage={(p) => adminApi.listUsers({ q: dq || undefined, role, status, sort, page: p, limit: 100 }).then((r) => ({ rows: r.data.users as UserRow[], totalPages: r.data.pagination.totalPages }))} />
        <SearchInput value={q} onChange={setQ} placeholder="Name, email or phone" width={300} />
        <Segmented value={role} onChange={setRole} items={[{ key: "all", label: "Everyone" }, { key: "donor", label: "Donors" }, { key: "seeker", label: "Seekers" }]} />
        <select className="select" style={{ width: 150 }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="all">Any status</option><option value="online">Online now</option><option value="active">Active</option><option value="banned">Banned</option><option value="unverified">Unverified</option>
        </select>
        <select className="select" style={{ width: 160 }} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="active">Recently active</option><option value="name">Name A–Z</option>
        </select>
      </div>

      <div className="card card-flush">
        {list.loading && !list.data ? <SkeletonRows rows={8} cols={5} /> : list.error ? (
          <Empty icon="alert" title="Couldn't load users" hint={list.error} action={<button className="btn btn-outline" onClick={list.reload}>Try again</button>} />
        ) : !list.data || list.data.users.length === 0 ? (
          <Empty icon="users" title="No users match" hint="Try a different search or clear the filters." />
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead><tr><th>User</th><th>Type</th><th>Status</th><th>Joined</th><th>Last seen</th><th /></tr></thead>
                <tbody>
                  {list.data.users.map((u) => (
                    <tr key={u._id} className="clickable" onClick={() => setParams({ open: u._id })}>
                      <td>
                        <div className="row" style={{ gap: 11 }}>
                          <Avatar name={u.name} src={u.profilePicture} online={u.isOnline} />
                          <div style={{ minWidth: 0 }}>
                            <div className="truncate" style={{ fontWeight: 600 }}>{u.name}</div>
                            <div className="truncate faint" style={{ fontSize: 12.5 }}>{u.email || u.phone || "—"}</div>
                          </div>
                        </div>
                      </td>
                      <td><span className="row" style={{ gap: 7 }}><span className={`badge ${u.role === "donor" ? "badge-coral" : "badge-indigo"}`}>{u.role}</span><BloodTag type={u.donor?.bloodType} /></span></td>
                      <td><StatusBadges u={u} /></td>
                      <td className="muted">{fmtDate(u.createdAt)}</td>
                      <td className="muted">{u.isOnline ? "now" : timeAgo(u.lastSeen)}</td>
                      <td style={{ textAlign: "right" }}><Icon name="chevright" size={16} style={{ color: "var(--text-faint)" }} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={list.data.pagination.currentPage} totalPages={list.data.pagination.totalPages} total={list.data.pagination.total} onPage={setPage} />
          </>
        )}
      </div>

      <UserDrawer id={openId} onClose={closeDrawer} onChanged={refresh} />
    </div>
  );
}

/* --------------------------- Drawer --------------------------- */
function UserDrawer({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const { hasPermission } = useAdminAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { confirm, prompt } = useConfirm();
  const [tab, setTab] = useState<"overview" | "devices" | "notes">("overview");
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState("");

  const detail = useLoad<any>(() => (id ? adminApi.getUser(id).then((r) => r.data) : Promise.resolve(null)), [id]);
  useEffect(() => { setTab("overview"); }, [id]);
  useEffect(() => { setNotes(detail.data?.user?.adminNotes || ""); }, [detail.data]);

  if (!id) return null;
  const d = detail.data;
  const u = d?.user;
  const canManage = hasPermission("manage_donors");

  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    try { await fn(); toast.success(ok); detail.reload(); onChanged(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  const ban = async () => {
    const reason = await prompt({ title: `Ban ${u.name}?`, message: "They're signed out of every device immediately and can't log back in. Any donor profile is hidden from search.", confirmLabel: "Ban account", danger: true, reasonLabel: "Reason" });
    if (reason) run(() => adminApi.banUser(id, reason), "Account banned");
  };
  const unban = async () => {
    if (await confirm({ title: `Lift the ban on ${u.name}?`, message: "They can sign in again. Their donor profile (if any) stays hidden until you reinstate it from the Donors page.", confirmLabel: "Lift ban" })) run(() => adminApi.unbanUser(id), "Ban lifted");
  };
  const restrictChat = async () => {
    const reason = await prompt({ title: `Restrict chat for ${u.name}?`, message: "They can't send chat messages for 24 hours. The rest of the app keeps working.", confirmLabel: "Restrict for 24h", reasonLabel: "Reason" });
    if (reason) run(() => adminApi.muteChatUser(id, { hours: 24, reason }), "Chat restricted");
  };
  const logout = async () => {
    if (await confirm({ title: "Sign out of all devices?", message: `${u.name} will need to log in again everywhere.`, confirmLabel: "Sign out" })) run(() => adminApi.forceLogoutUser(id), "Signed out everywhere");
  };

  return (
    <Drawer open title={u ? u.name : "Loading…"} subtitle={u ? (u.email || u.phone) : undefined} onClose={onClose}>
      {detail.loading && !d ? <SkeletonRows rows={6} cols={2} /> : detail.error || !u ? (
        <Empty icon="alert" title="Couldn't load this user" hint={detail.error} />
      ) : (
        <>
          <div className="row" style={{ gap: 14, marginBottom: 16 }}>
            <Avatar name={u.name} src={u.profilePicture} online={u.isOnline} size={56} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <span className={`badge ${u.role === "donor" ? "badge-coral" : "badge-indigo"}`}>{u.role}</span>
                <BloodTag type={d.donor?.bloodType} />
                {u.isBanned ? <span className="badge badge-coral">Banned</span> : u.isOnline ? <span className="badge badge-success"><span className="dot" />Online</span> : <span className="badge badge-muted">Last seen {timeAgo(u.lastSeen)}</span>}
              </div>
              <div className="faint" style={{ fontSize: 12.5, marginTop: 6 }}>Joined {fmtDate(u.createdAt)} · {u.authProvider || "email"} sign-in · {u.isVerified ? "email verified" : "email not verified"}</div>
            </div>
          </div>

          {u.chatMutedUntil && new Date(u.chatMutedUntil) > new Date() && (
            <div style={{ background: "color-mix(in srgb, var(--amber) 14%, transparent)", color: "var(--amber)", borderRadius: 10, padding: "10px 14px", marginBottom: 14, fontSize: 13.5 }}>
              <strong>Chat restricted until {fmtDate(u.chatMutedUntil, true)}.</strong> {u.chatMuteReason}
            </div>
          )}
          {u.isBanned && (
            <div style={{ background: "var(--crimson-soft)", color: "var(--crimson)", borderRadius: 10, padding: "10px 14px", marginBottom: 14, fontSize: 13.5 }}>
              <strong>Banned {fmtDate(u.bannedAt)}.</strong> {u.banReason}
            </div>
          )}

          <div className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
            {hasPermission("support_inbox") && <button className="btn btn-outline btn-sm" onClick={() => navigate(`/support?user=${id}`)}><Icon name="chat" size={15} />Message</button>}
            {hasPermission("send_broadcasts") && <button className="btn btn-outline btn-sm" onClick={() => setNotifyOpen(true)}><Icon name="bell" size={15} />Send notification</button>}
            {hasPermission("monitor_chats") && <button className="btn btn-outline btn-sm" onClick={() => navigate(`/chat-monitor?user=${id}`)}><Icon name="eye" size={15} />View chats</button>}
            {hasPermission("monitor_chats") && (u.chatMutedUntil && new Date(u.chatMutedUntil) > new Date()
              ? <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => run(() => adminApi.unmuteChatUser(id), "Chat access restored")}><Icon name="chat" size={15} />Restore chat</button>
              : <button className="btn btn-outline btn-sm" disabled={busy} onClick={restrictChat}><Icon name="chat" size={15} />Restrict chat</button>)}
            {canManage && <button className="btn btn-outline btn-sm" disabled={busy} onClick={logout}><Icon name="logout" size={15} />Sign out everywhere</button>}
            {canManage && (u.isBanned
              ? <button className="btn btn-outline btn-sm" disabled={busy} onClick={unban}><Icon name="unlock" size={15} />Lift ban</button>
              : <button className="btn btn-danger btn-sm" disabled={busy} onClick={ban}><Icon name="ban" size={15} />Ban</button>)}
          </div>

          <Tabs value={tab} onChange={setTab} items={[{ key: "overview", label: "Overview" }, { key: "devices", label: "Devices", count: d.sessions.length }, { key: "notes", label: "Staff notes" }]} />

          {tab === "overview" && (
            <div style={{ display: "grid", gap: 18 }}>
              <section>
                <h4 className="card-title" style={{ marginBottom: 8 }}>Contact</h4>
                <dl style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: "8px 12px", margin: 0 }}>
                  <dt className="muted">Email</dt><dd style={{ margin: 0 }}>{u.email || "—"}</dd>
                  <dt className="muted">Phone</dt><dd style={{ margin: 0 }}>{u.phone || "—"}</dd>
                  <dt className="muted">Language</dt><dd style={{ margin: 0 }}>{u.language === "ur" ? "Urdu" : "English"}</dd>
                </dl>
              </section>

              {d.donor && (
                <section>
                  <div className="row" style={{ marginBottom: 8 }}>
                    <h4 className="card-title">Donor profile</h4><div className="spacer" />
                    <Link to={`/donors/${d.donor._id}`} className="btn btn-ghost btn-sm">Open donor record<Icon name="external" size={14} /></Link>
                  </div>
                  <div className="grid" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 10 }}>
                    {[
                      ["Blood group", d.donor.bloodType], ["Location", [d.donor.district, d.donor.province].filter(Boolean).join(", ") || "—"],
                      ["Available", d.donor.isAvailable ? "Yes" : "No"], ["Lives saved", d.donor.livesSaved ?? 0],
                      ["Rating", d.donor.totalRatings ? `${(d.donor.rating || 0).toFixed(1)} (${d.donor.totalRatings})` : "—"],
                      ["Listing", d.donor.isSuspended ? "Suspended" : d.donor.isFlagged ? "Flagged" : "Public"],
                    ].map(([k, v]) => (
                      <div key={String(k)} style={{ background: "var(--surface-alt)", borderRadius: 10, padding: "10px 12px" }}>
                        <div className="faint" style={{ fontSize: 11.5 }}>{k}</div><div style={{ fontWeight: 600, marginTop: 2 }}>{String(v)}</div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section>
                <h4 className="card-title" style={{ marginBottom: 8 }}>Activity</h4>
                <div className="grid" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 10 }}>
                  <div style={{ background: "var(--surface-alt)", borderRadius: 10, padding: "10px 12px" }}><div className="faint" style={{ fontSize: 11.5 }}>Requests made</div><div className="num" style={{ fontWeight: 700, fontSize: 20 }}>{d.activity.requestsTotal}</div></div>
                  <div style={{ background: "var(--surface-alt)", borderRadius: 10, padding: "10px 12px" }}><div className="faint" style={{ fontSize: 11.5 }}>Completed</div><div className="num" style={{ fontWeight: 700, fontSize: 20 }}>{d.activity.requestsByStatus.completed || 0}</div></div>
                  <div style={{ background: "var(--surface-alt)", borderRadius: 10, padding: "10px 12px" }}><div className="faint" style={{ fontSize: 11.5 }}>Unread alerts</div><div className="num" style={{ fontWeight: 700, fontSize: 20 }}>{d.activity.unreadNotifications}</div></div>
                </div>
                {d.activity.donorActivity && (
                  <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>As a donor: {Object.entries(d.activity.donorActivity).map(([k, v]) => `${v} ${k}`).join(" · ") || "no requests received yet"}</p>
                )}
                {d.support && <p className="muted" style={{ fontSize: 13 }}>Support chat: <strong>{d.support.status}</strong>, last message {timeAgo(d.support.lastMessageAt)}.</p>}
              </section>
            </div>
          )}

          {tab === "devices" && (
            d.sessions.length === 0 ? <Empty icon="phoneapp" title="No active sessions" hint="This user isn't signed in anywhere right now." /> : (
              <div style={{ display: "grid", gap: 10 }}>
                {d.sessions.map((s: any) => (
                  <div key={s._id} className="row" style={{ gap: 12, background: "var(--surface-alt)", borderRadius: 10, padding: "12px 14px" }}>
                    <Icon name="phoneapp" size={20} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="truncate" style={{ fontWeight: 600 }}>{s.device || "Unknown device"}</div>
                      <div className="faint" style={{ fontSize: 12.5 }}>{s.ip || "IP unknown"} · active {timeAgo(s.lastUsedAt || s.createdAt)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {tab === "notes" && (
            <div className="field">
              <label>Private notes (never shown to the user)</label>
              <textarea className="textarea" rows={7} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} disabled={!canManage} placeholder="Context for the next person who helps this user…" />
              {canManage && <div><button className="btn btn-primary btn-sm" disabled={busy || notes === (u.adminNotes || "")} onClick={() => run(() => adminApi.saveUserNotes(id, notes), "Notes saved")}>Save notes</button></div>}
            </div>
          )}
        </>
      )}

      <NotifyModal open={notifyOpen} name={u?.name} onClose={() => setNotifyOpen(false)} onSend={(t, m) => run(() => adminApi.notifyUser(id, { title: t, message: m }), "Notification sent").then(() => setNotifyOpen(false))} busy={busy} />
    </Drawer>
  );
}

function NotifyModal({ open, name, onClose, onSend, busy }: { open: boolean; name?: string; onClose: () => void; onSend: (t: string, m: string) => void; busy: boolean }) {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => { if (open) { setTitle(""); setMessage(""); } }, [open]);
  return (
    <Modal open={open} title={`Notify ${name || "user"}`} onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !title.trim() || !message.trim()} onClick={() => onSend(title.trim(), message.trim())}><Icon name="send" size={15} />Send</button></>}>
      <div style={{ display: "grid", gap: 12 }}>
        <div className="field"><label>Title</label><input className="input" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="field"><label>Message</label><textarea className="textarea" rows={4} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} /><span className="hint">Delivered as an in-app notification and a push if they have it enabled.</span></div>
      </div>
    </Modal>
  );
}
