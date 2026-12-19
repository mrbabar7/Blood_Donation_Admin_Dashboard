import React, { useEffect, useMemo, useState } from "react";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import { Avatar, Empty, Field, PageHeader, SkeletonRows, Tabs, useLoad } from "../ui/kit";
import { Drawer, Modal, useConfirm, useToast } from "../ui/overlays";
import Icon from "../ui/Icon";
import { errMsg, fmtDate, timeAgo } from "../ui/format";

type Member = { _id: string; name: string; email: string; role: string; status: "active" | "invited" | "disabled"; totpEnabled?: boolean; lastLoginAt?: string; createdAt: string };
type Role = { _id?: string; key: string; name: string; description: string; permissions: string[]; isSystem: boolean; memberCount: number };
type Perm = { key: string; label: string; group: string; description: string };
const STATUS: Record<string, { t: string; c: string }> = { active: { t: "Active", c: "badge-success" }, invited: { t: "Invited", c: "badge-amber" }, disabled: { t: "Suspended", c: "badge-coral" } };

export default function TeamRoles() {
  const [tab, setTab] = useState<"members" | "roles">("members");
  const load = useLoad<{ team: Member[]; roles: Role[]; catalog: Perm[] }>(() => adminApi.listTeam().then((r) => r.data), []);
  const d = load.data;
  return (
    <div>
      <PageHeader title="Team & roles" subtitle="Invite staff, decide exactly what each role can do, and suspend or remove access instantly." />
      <Tabs<"members" | "roles"> value={tab} onChange={setTab} items={[{ key: "members", label: "Members", icon: "users", count: d?.team.length }, { key: "roles", label: "Roles & permissions", icon: "key", count: d?.roles.length }]} />
      {load.loading && !d ? <div className="card card-flush"><SkeletonRows rows={5} cols={5} /></div> : load.error || !d ? <div className="card"><Empty icon="alert" title="Couldn't load the team" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} /></div>
        : tab === "members" ? <Members team={d.team} roles={d.roles} reload={load.reload} /> : <Roles roles={d.roles} catalog={d.catalog} reload={load.reload} />}
    </div>
  );
}

/* ------------------------------ Members ------------------------------ */
function Members({ team, roles, reload }: { team: Member[]; roles: Role[]; reload: () => void }) {
  const { admin } = useAdminAuth();
  const toast = useToast();
  const { confirm } = useConfirm();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [creds, setCreds] = useState<{ email: string; password: string; title: string } | null>(null);
  const [activityFor, setActivityFor] = useState<Member | null>(null);
  const roleName = (k: string) => roles.find((r) => r.key === k)?.name || k;

  const run = async (fn: () => Promise<any>, ok: string) => { try { const r = await fn(); toast.success(ok); reload(); return r; } catch (e) { toast.error(errMsg(e)); } };
  const setRole = (m: Member, role: string) => run(() => adminApi.updateTeamMember(m._id, { role }), "Role updated");
  const suspend = async (m: Member) => { if (await confirm({ title: `Suspend ${m.name}?`, message: "They're signed out immediately and can't log in until you reactivate them.", confirmLabel: "Suspend", danger: true })) run(() => adminApi.updateTeamMember(m._id, { status: "disabled" }), "Suspended"); };
  const reactivate = (m: Member) => run(() => adminApi.updateTeamMember(m._id, { status: "active" }), "Reactivated");
  const logout = async (m: Member) => { if (await confirm({ title: `Sign ${m.name} out everywhere?`, confirmLabel: "Sign out" })) run(() => adminApi.forceLogoutTeamMember(m._id), "Sessions ended"); };
  const reset = async (m: Member) => { if (await confirm({ title: `Reset ${m.name}'s password?`, message: "A new temporary password is created and all their sessions end.", confirmLabel: "Reset password" })) { const r = await run(() => adminApi.resetTeamPassword(m._id), "Password reset"); if (r) setCreds({ email: m.email, password: r.data.tempPassword, title: "Password reset" }); } };
  const remove = async (m: Member) => { if (await confirm({ title: `Remove ${m.name}?`, message: "Their account is deleted. Their past actions stay in the audit log.", confirmLabel: "Remove", danger: true })) run(() => adminApi.removeTeamMember(m._id), "Removed"); };

  return (
    <div>
      <div className="toolbar"><div className="spacer" /><button className="btn btn-primary" onClick={() => setInviteOpen(true)}><Icon name="plus" size={16} />Invite member</button></div>
      <div className="card card-flush"><div className="table-wrap"><table>
        <thead><tr><th>Member</th><th>Role</th><th>Status</th><th>2-step</th><th>Last sign-in</th><th /></tr></thead>
        <tbody>{team.map((m) => {
          const self = m._id === admin?.id;
          return (
            <tr key={m._id}>
              <td><div className="row" style={{ gap: 11 }}><Avatar name={m.name} /><div><div style={{ fontWeight: 600 }}>{m.name}{self && <span className="faint"> (you)</span>}</div><div className="faint" style={{ fontSize: 12.5 }}>{m.email}</div></div></div></td>
              <td><select className="select" style={{ width: 190, height: 32 }} disabled={self} value={m.role} onChange={(e) => setRole(m, e.target.value)} aria-label={`Role for ${m.name}`}>
                {!roles.some((r) => r.key === m.role) && <option value={m.role}>{m.role}</option>}
                {roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
              </select></td>
              <td><span className={`badge ${STATUS[m.status]?.c}`}>{STATUS[m.status]?.t || m.status}</span></td>
              <td>{m.totpEnabled ? <span className="badge badge-success"><Icon name="shieldcheck" size={12} />On</span> : <span className="badge badge-muted">Off</span>}</td>
              <td className="muted">{m.lastLoginAt ? timeAgo(m.lastLoginAt) : "Never"}</td>
              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                <button className="btn btn-ghost btn-icon btn-sm" title="Activity & sessions" aria-label="Activity" onClick={() => setActivityFor(m)}><Icon name="history" size={15} /></button>
                {!self && <>
                  {m.status === "disabled" ? <button className="btn btn-ghost btn-icon btn-sm" title="Reactivate" aria-label="Reactivate" onClick={() => reactivate(m)}><Icon name="unlock" size={15} /></button> : <button className="btn btn-ghost btn-icon btn-sm" title="Suspend" aria-label="Suspend" onClick={() => suspend(m)}><Icon name="ban" size={15} /></button>}
                  <button className="btn btn-ghost btn-icon btn-sm" title="Reset password" aria-label="Reset password" onClick={() => reset(m)}><Icon name="key" size={15} /></button>
                  <button className="btn btn-ghost btn-icon btn-sm" title="Sign out everywhere" aria-label="Sign out" onClick={() => logout(m)}><Icon name="logout" size={15} /></button>
                  <button className="btn btn-ghost btn-icon btn-sm" title="Remove" aria-label="Remove" onClick={() => remove(m)}><Icon name="trash" size={15} /></button>
                </>}
              </td>
            </tr>
          );
        })}</tbody>
      </table></div></div>
      <p className="faint" style={{ fontSize: 12.5 }}>Role and access changes sign the person out so the new permissions apply immediately. {roleName("platform_admin")} is the only role that can manage the team; there must always be one active.</p>

      <InviteModal open={inviteOpen} roles={roles} onClose={() => setInviteOpen(false)} onDone={(c) => { setInviteOpen(false); setCreds(c); reload(); }} />
      <Modal open={!!creds} title={creds?.title || "Credentials"} onClose={() => setCreds(null)} footer={<button className="btn btn-primary" onClick={() => setCreds(null)}>Done</button>}>
        {creds && <div style={{ display: "grid", gap: 10 }}>
          <p className="muted" style={{ margin: 0 }}>Share this with them directly. It is shown <strong>only once</strong> and they should change it after signing in.</p>
          <div style={{ background: "var(--surface-alt)", borderRadius: 10, padding: 12 }}><div className="faint" style={{ fontSize: 12 }}>Email</div><div>{creds.email}</div><div className="faint" style={{ fontSize: 12, marginTop: 8 }}>Temporary password</div>
            <div className="row" style={{ gap: 8 }}><code style={{ fontSize: 16 }}>{creds.password}</code><button className="btn btn-outline btn-sm" onClick={() => { navigator.clipboard?.writeText(creds.password); toast.success("Copied"); }}><Icon name="copy" size={14} />Copy</button></div></div>
        </div>}
      </Modal>
      <ActivityDrawer member={activityFor} onClose={() => setActivityFor(null)} />
    </div>
  );
}

function InviteModal({ open, roles, onClose, onDone }: { open: boolean; roles: Role[]; onClose: () => void; onDone: (c: { email: string; password: string; title: string }) => void }) {
  const toast = useToast();
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [role, setRole] = useState("support_agent"); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setName(""); setEmail(""); setRole("support_agent"); } }, [open]);
  const submit = async () => { setBusy(true); try { const r = await adminApi.inviteTeamMember({ name, email, role }); onDone({ email, password: r.data.tempPassword, title: "Member invited" }); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } };
  const picked = roles.find((r) => r.key === role);
  return (
    <Modal open={open} title="Invite a team member" onClose={onClose} footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !name.trim() || !email.trim()} onClick={submit}>Create account</button></>}>
      <div style={{ display: "grid", gap: 12 }}>
        <Field label="Full name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Role" hint={picked ? `${picked.permissions.length} permission(s). ${picked.description}` : undefined}><select className="select" value={role} onChange={(e) => setRole(e.target.value)}>{roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select></Field>
      </div>
    </Modal>
  );
}

function ActivityDrawer({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const detail = useLoad<any>(() => (member ? adminApi.teamMemberActivity(member._id).then((r) => r.data) : Promise.resolve(null)), [member?._id]);
  if (!member) return null;
  const d = detail.data;
  return (
    <Drawer open title={member.name} subtitle="Recent activity and active sessions" onClose={onClose}>
      {detail.loading && !d ? <SkeletonRows rows={5} cols={2} /> : !d ? <Empty icon="alert" title="Couldn't load activity" hint={detail.error} /> : (
        <div style={{ display: "grid", gap: 20 }}>
          <section><h4 className="card-title" style={{ marginBottom: 8 }}>Active sessions ({d.sessions.length})</h4>
            {d.sessions.length === 0 ? <span className="muted">Not signed in anywhere.</span> : d.sessions.map((s: any) => (
              <div key={s._id} className="row" style={{ gap: 10, padding: "8px 0", borderBottom: "1px solid var(--border)" }}><Icon name="globe" size={16} /><div style={{ flex: 1, minWidth: 0 }}><div className="truncate">{String(s.userAgent || "Unknown browser").slice(0, 70)}</div><div className="faint" style={{ fontSize: 12 }}>{s.ipAddress || "IP unknown"} · active {timeAgo(s.lastActivityAt || s.createdAt)}</div></div></div>
            ))}</section>
          <section><h4 className="card-title" style={{ marginBottom: 8 }}>Recent actions</h4>
            {d.logs.length === 0 ? <span className="muted">No recorded actions yet.</span> : d.logs.map((l: any) => (
              <div key={l._id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}><div>{l.action}</div><div className="faint" style={{ fontSize: 12 }}>{fmtDate(l.createdAt, true)}{l.category ? ` · ${l.category}` : ""}</div></div>
            ))}</section>
        </div>
      )}
    </Drawer>
  );
}

/* ------------------------------ Roles ------------------------------ */
function Roles({ roles, catalog, reload }: { roles: Role[]; catalog: Perm[]; reload: () => void }) {
  const toast = useToast();
  const { confirm } = useConfirm();
  const [editing, setEditing] = useState<Partial<Role> | null>(null);
  const groups = useMemo(() => { const g: Record<string, Perm[]> = {}; catalog.forEach((p) => { (g[p.group] = g[p.group] || []).push(p); }); return g; }, [catalog]);

  const del = async (r: Role) => { if (await confirm({ title: `Delete the “${r.name}” role?`, confirmLabel: "Delete", danger: true })) { try { await adminApi.deleteRole(r._id!); toast.success("Role deleted"); reload(); } catch (e) { toast.error(errMsg(e)); } } };

  return (
    <div>
      <div className="toolbar"><span className="muted">Built-in roles are fixed. Create your own to fit how your team works.</span><div className="spacer" /><button className="btn btn-primary" onClick={() => setEditing({ name: "", description: "", permissions: [] })}><Icon name="plus" size={16} />New role</button></div>

      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", marginBottom: 20 }}>
        {roles.map((r) => (
          <div key={r.key} className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="row" style={{ gap: 8 }}><h3 className="card-title" style={{ flex: 1 }}>{r.name}</h3>{r.isSystem ? <span className="badge badge-muted">Built-in</span> : <span className="badge badge-indigo">Custom</span>}</div>
            <div className="muted" style={{ fontSize: 13, minHeight: 18 }}>{r.description}</div>
            <div className="row" style={{ gap: 5, flexWrap: "wrap" }}>
              {r.permissions.length === 0 ? <span className="faint">No permissions</span> : r.permissions.map((p) => <span key={p} className="badge badge-muted" style={{ textTransform: "none", fontSize: 11 }}>{catalog.find((c) => c.key === p)?.label || p}</span>)}
            </div>
            <div className="row" style={{ marginTop: "auto" }}><span className="faint" style={{ fontSize: 12.5 }}>{r.memberCount} member{r.memberCount === 1 ? "" : "s"}</span><div className="spacer" />
              {!r.isSystem && <><button className="btn btn-ghost btn-sm" onClick={() => setEditing({ ...r })}><Icon name="edit" size={14} />Edit</button><button className="btn btn-ghost btn-icon btn-sm" onClick={() => del(r)} aria-label="Delete"><Icon name="trash" size={15} /></button></>}
            </div>
          </div>
        ))}
      </div>

      <div className="card card-flush">
        <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)" }}><h3 className="card-title">Permission matrix</h3></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Permission</th>{roles.map((r) => <th key={r.key} style={{ textAlign: "center" }}>{r.name}</th>)}</tr></thead>
          <tbody>{catalog.map((p) => (
            <tr key={p.key}><td><div style={{ fontWeight: 600 }}>{p.label}</div><div className="faint" style={{ fontSize: 12 }}>{p.description}</div></td>
              {roles.map((r) => <td key={r.key} style={{ textAlign: "center" }}>{r.permissions.includes(p.key) ? <span style={{ color: "var(--success)" }}><Icon name="check" size={17} stroke={2.4} /></span> : <span className="faint">—</span>}</td>)}</tr>
          ))}</tbody>
        </table></div>
      </div>

      <RoleModal role={editing} groups={groups} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />
    </div>
  );
}

function RoleModal({ role, groups, onClose, onSaved }: { role: Partial<Role> | null; groups: Record<string, Perm[]>; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(""); const [description, setDescription] = useState(""); const [perms, setPerms] = useState<string[]>([]); const [busy, setBusy] = useState(false);
  useEffect(() => { if (role) { setName(role.name || ""); setDescription(role.description || ""); setPerms(role.permissions || []); } }, [role]);
  const toggle = (k: string) => setPerms((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  const save = async () => {
    setBusy(true);
    try { if (role?._id) await adminApi.updateRole(role._id, { name, description, permissions: perms }); else await adminApi.createRole({ name, description, permissions: perms }); toast.success("Role saved"); onSaved(); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!role} wide title={role?._id ? "Edit role" : "New role"} onClose={onClose} footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !name.trim()} onClick={save}>Save role</button></>}>
      <div style={{ display: "grid", gap: 14 }}>
        <div className="grid" style={{ gridTemplateColumns: "1fr 1.5fr", gap: 12 }}>
          <Field label="Role name"><input className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Night-shift support" /></Field>
          <Field label="Description"><input className="input" value={description} maxLength={240} onChange={(e) => setDescription(e.target.value)} /></Field>
        </div>
        {Object.entries(groups).map(([g, items]) => (
          <div key={g}><div className="muted" style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>{g}</div>
            {items.map((p) => (
              <label key={p.key} className="row" style={{ gap: 12, padding: "7px 0", alignItems: "flex-start", cursor: "pointer" }}>
                <input type="checkbox" checked={perms.includes(p.key)} onChange={() => toggle(p.key)} style={{ marginTop: 3, accentColor: "var(--crimson)" }} />
                <div><div style={{ fontWeight: 600 }}>{p.label}</div><div className="faint" style={{ fontSize: 12.5 }}>{p.description}</div></div>
              </label>
            ))}</div>
        ))}
      </div>
    </Modal>
  );
}
