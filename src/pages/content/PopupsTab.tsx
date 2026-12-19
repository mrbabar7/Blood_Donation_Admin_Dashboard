import React, { useState } from "react";
import { adminApi } from "../../api/admin";
import { Empty, Field, Segmented, Skeleton, Stat, Switch, useLoad } from "../../ui/kit";
import { useLiveRefresh } from "../../context/useLiveRefresh";
import { Modal, useConfirm, useToast } from "../../ui/overlays";
import Icon from "../../ui/Icon";
import { errMsg, fmtDate } from "../../ui/format";

type Ann = {
  _id: string; title: string; description: string; icon: string; imageUrl?: string; gradientFrom: string; gradientTo: string;
  actionType: "navigate" | "link" | "none"; actionTarget: string; actionText: string; audience: "all" | "donor" | "seeker";
  startDate: string | null; endDate: string | null; isActive: boolean; priority: number; displayFrequency: string;
};
const BLANK: Partial<Ann> = { title: "", description: "", icon: "🩸", gradientFrom: "#C8203B", gradientTo: "#7A1224", actionType: "none", actionTarget: "", actionText: "", audience: "all", startDate: null, endDate: null, isActive: true, priority: 0, displayFrequency: "once_per_session" };

const toLocalInput = (iso?: string | null) => { if (!iso) return ""; const d = new Date(iso); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

function Preview({ a }: { a: Partial<Ann> }) {
  const grad = `linear-gradient(135deg, ${a.gradientFrom || "#C8203B"}, ${a.gradientTo || "#7A1224"})`;
  return (
    <div className="phone" aria-label="Popup preview on a phone">
      <div className="screen">
        <span className="notch" />
        <div className="pop-card">
          <div style={{ background: grad, color: "#fff", padding: "26px 18px 22px", textAlign: "center" }}>
            <div style={{ fontSize: 44, lineHeight: 1 }}>{a.icon || "🎉"}</div>
          </div>
          <div style={{ padding: "16px 18px 14px", textAlign: "center" }}>
            <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 18, lineHeight: 1.25 }}>{a.title || "Popup title"}</div>
            <div style={{ color: "#5c6474", fontSize: 13.5, marginTop: 8, lineHeight: 1.55 }}>{a.description || "Your message shows here."}</div>
            {a.actionType !== "none" && <div style={{ marginTop: 16, background: grad, color: "#fff", borderRadius: 999, padding: "10px 16px", fontWeight: 700, fontSize: 13.5 }}>{a.actionText || "Learn more"}</div>}
            <div style={{ marginTop: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 12, color: "#8c93a1" }}><span style={{ width: 13, height: 13, border: "1.5px solid #b5bac5", borderRadius: 3, display: "inline-block" }} />Don't show this again</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PopupsTab({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const { confirm } = useConfirm();
  const list = useLoad<Ann[]>(() => adminApi.listAnnouncements().then((r) => r.data.announcements), []);
  const [editing, setEditing] = useState<Partial<Ann> | null>(null);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<"all" | "live" | "scheduled" | "paused" | "expired">("all");
  useLiveRefresh("content", () => list.reload());
  const republish = async (a: Ann) => {
    if (!(await confirm({ title: "Show this popup again?", message: `Everyone who already closed “${a.title}” — including people who ticked “Don't show this again” — will see it once more the next time they open the app.`, confirmLabel: "Show again to everyone" }))) return;
    try { await adminApi.republishAnnouncement(a._id); toast.success("Done — users will see it again"); list.reload(); } catch (e) { toast.error(errMsg(e)); }
  };
  const duplicate = (a: Ann) => { const { _id, ...rest } = a as any; setEditing({ ...rest, title: `${a.title} (copy)`, isActive: false }); };

  const save = async () => {
    if (!editing) return;
    if (!editing.title?.trim() || !editing.description?.trim()) { toast.error("Title and message are required."); return; }
    if (editing.actionType !== "none" && !editing.actionTarget?.trim()) { toast.error("Add where the button should go, or set the button to “None”."); return; }
    setSaving(true);
    try {
      const body = { ...editing, startDate: editing.startDate || null, endDate: editing.endDate || null };
      delete (body as any)._id;
      if (editing._id) await adminApi.updateAnnouncement(editing._id, body); else await adminApi.createAnnouncement(body);
      toast.success("Popup saved"); setEditing(null); list.reload(); onChanged();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };
  const toggle = async (a: Ann) => { try { await adminApi.toggleAnnouncement(a._id); list.reload(); onChanged(); } catch (e) { toast.error(errMsg(e)); } };
  const del = async (a: Ann) => { if (await confirm({ title: `Delete “${a.title}”?`, message: "It stops showing in the app right away.", confirmLabel: "Delete", danger: true })) { try { await adminApi.deleteAnnouncement(a._id); list.reload(); onChanged(); } catch (e) { toast.error(errMsg(e)); } } };

  const now = Date.now();
  const state = (a: Ann) => {
    if (!a.isActive) return { t: "Paused", c: "badge-muted" };
    if (a.startDate && new Date(a.startDate).getTime() > now) return { t: "Scheduled", c: "badge-indigo" };
    if (a.endDate && new Date(a.endDate).getTime() < now) return { t: "Expired", c: "badge-muted" };
    return { t: "Live", c: "badge-success" };
  };
  const counts = { live: 0, scheduled: 0, paused: 0, expired: 0 } as Record<string, number>;
  (list.data || []).forEach((a) => { counts[state(a).t.toLowerCase()] += 1; });
  const shown = (list.data || []).filter((a) => view === "all" || state(a).t.toLowerCase() === view);
  const set = (patch: Partial<Ann>) => setEditing((e) => ({ ...(e || {}), ...patch }));

  return (
    <div>
      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", marginBottom: 14 }}>
        <Stat label="Live now" value={counts.live} tone={counts.live ? "ok" : undefined} /><Stat label="Scheduled" value={counts.scheduled} /><Stat label="Paused" value={counts.paused} /><Stat label="Expired" value={counts.expired} />
      </div>
      <div className="card row" style={{ marginBottom: 14, gap: 12, background: "color-mix(in srgb, var(--indigo) 7%, var(--surface))" }}>
        <Icon name="info" size={18} style={{ color: "var(--indigo)", flex: "none" }} />
        <span style={{ fontSize: 13.5 }}>People see a popup <strong>once per login session</strong> — closing it (or restarting the app) won't bring it back. It shows again when they <strong>sign in again</strong>, or when you <strong>edit it or press “Show again”</strong>. “Don't show this again” hides it until you change it.</span>
      </div>
      <div className="toolbar"><Segmented<"all" | "live" | "scheduled" | "paused" | "expired"> value={view} onChange={setView} items={[{ key: "all", label: "All" }, { key: "live", label: "Live" }, { key: "scheduled", label: "Scheduled" }, { key: "paused", label: "Paused" }, { key: "expired", label: "Expired" }]} /><span className="muted hide-sm">Popups appear when users open the app. Schedule them, target donors or seekers, and pause any time.</span><div className="spacer" /><button className="btn btn-primary" onClick={() => setEditing({ ...BLANK })}><Icon name="plus" size={16} />New popup</button></div>
      {list.loading && !list.data ? <div className="grid" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>{[0, 1, 2].map((i) => <Skeleton key={i} h={190} r={14} />)}</div>
        : list.error ? <div className="card"><Empty icon="alert" title="Couldn't load popups" hint={list.error} /></div>
        : !list.data || list.data.length === 0 ? <div className="card"><Empty icon="megaphone" title="No popups yet" hint="Announce a blood drive, a new feature or an emergency appeal." action={<button className="btn btn-primary" onClick={() => setEditing({ ...BLANK })}>Create the first popup</button>} /></div>
        : (
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}>
            {shown.map((a) => { const st = state(a); return (
              <div key={a._id} className="card card-flush" style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ background: `linear-gradient(135deg, ${a.gradientFrom}, ${a.gradientTo})`, color: "#fff", padding: "18px 18px 16px" }}>
                  <div className="row" style={{ gap: 10 }}><span style={{ fontSize: 26 }}>{a.icon}</span><strong style={{ fontFamily: "var(--font-display)", fontSize: 16 }} className="truncate">{a.title}</strong></div>
                  <div style={{ opacity: 0.9, fontSize: 13, marginTop: 6, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{a.description}</div>
                </div>
                <div style={{ padding: 14, display: "grid", gap: 10, flex: 1 }}>
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    <span className={`badge ${st.c}`}>{st.t}</span><span className="badge badge-muted">{a.audience === "all" ? "Everyone" : a.audience + "s"}</span>
                    <span className="badge badge-muted" style={{ textTransform: "none" }}>{a.displayFrequency.replace(/_/g, " ")}</span>
                  </div>
                  <div className="faint" style={{ fontSize: 12.5 }}>{a.startDate || a.endDate ? `${a.startDate ? fmtDate(a.startDate) : "Now"} → ${a.endDate ? fmtDate(a.endDate) : "no end"}` : "Always on while active"}</div>
                  <div className="row" style={{ marginTop: "auto" }}>
                    <Switch checked={a.isActive} onChange={() => toggle(a)} label="Active" /><span className="muted" style={{ fontSize: 12.5 }}>{a.isActive ? "Active" : "Paused"}</span><div className="spacer" />
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => republish(a)} aria-label="Show again to everyone" title="Show again to everyone"><Icon name="refresh" size={15} /></button>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => duplicate(a)} aria-label="Duplicate" title="Duplicate"><Icon name="file" size={15} /></button>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setEditing({ ...a })} aria-label="Edit"><Icon name="edit" size={15} /></button>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => del(a)} aria-label="Delete"><Icon name="trash" size={15} /></button>
                  </div>
                </div>
              </div>
            ); })}
          </div>
        )}

      <Modal open={!!editing} wide title={editing?._id ? "Edit popup" : "New popup"} onClose={() => setEditing(null)}
        footer={<><button className="btn btn-outline" onClick={() => setEditing(null)}>Cancel</button><button className="btn btn-primary" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save popup"}</button></>}>
        {editing && (
          <div className="grid grid-stack" style={{ gridTemplateColumns: "minmax(0,1.2fr) minmax(0,1fr)", gap: 22 }}>
            <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
              <div className="grid" style={{ gridTemplateColumns: "70px 1fr", gap: 10 }}>
                <Field label="Icon"><input className="input" style={{ textAlign: "center", fontSize: 18 }} value={editing.icon || ""} maxLength={4} onChange={(e) => set({ icon: e.target.value })} /></Field>
                <Field label="Title"><input className="input" value={editing.title || ""} maxLength={80} onChange={(e) => set({ title: e.target.value })} /></Field>
              </div>
              <Field label="Message"><textarea className="textarea" rows={3} value={editing.description || ""} maxLength={400} onChange={(e) => set({ description: e.target.value })} /></Field>
              <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Field label="Gradient from"><input type="color" className="input" style={{ padding: 3 }} value={editing.gradientFrom || "#C8203B"} onChange={(e) => set({ gradientFrom: e.target.value })} /></Field>
                <Field label="Gradient to"><input type="color" className="input" style={{ padding: 3 }} value={editing.gradientTo || "#7A1224"} onChange={(e) => set({ gradientTo: e.target.value })} /></Field>
              </div>
              <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Field label="Button does"><select className="select" value={editing.actionType} onChange={(e) => set({ actionType: e.target.value as Ann["actionType"] })}><option value="none">Nothing (just close)</option><option value="navigate">Open a screen in the app</option><option value="link">Open a web link</option></select></Field>
                <Field label="Button text"><input className="input" disabled={editing.actionType === "none"} value={editing.actionText || ""} maxLength={30} onChange={(e) => set({ actionText: e.target.value })} /></Field>
              </div>
              {editing.actionType !== "none" && <Field label={editing.actionType === "link" ? "Web address" : "App route"} hint={editing.actionType === "navigate" ? "e.g. /directory/ambulances" : "Starts with https://"}><input className="input" value={editing.actionTarget || ""} onChange={(e) => set({ actionTarget: e.target.value })} /></Field>}
              <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Field label="Show to"><select className="select" value={editing.audience} onChange={(e) => set({ audience: e.target.value as Ann["audience"] })}><option value="all">Everyone</option><option value="donor">Donors only</option><option value="seeker">Seekers only</option></select></Field>
                <Field label="How often"><select className="select" value={editing.displayFrequency} onChange={(e) => set({ displayFrequency: e.target.value })}><option value="once_per_session">Once per login session (recommended)</option><option value="once_per_day">At most once a day</option><option value="always">Every time the app opens</option></select></Field>
              </div>
              <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Field label="Starts (optional)"><input type="datetime-local" className="input" value={toLocalInput(editing.startDate)} onChange={(e) => set({ startDate: e.target.value ? new Date(e.target.value).toISOString() : null })} /></Field>
                <Field label="Ends (optional)"><input type="datetime-local" className="input" value={toLocalInput(editing.endDate)} onChange={(e) => set({ endDate: e.target.value ? new Date(e.target.value).toISOString() : null })} /></Field>
              </div>
              <div className="row"><Switch checked={!!editing.isActive} onChange={(v) => set({ isActive: v })} label="Active" /><span>Active</span></div>
            </div>
            <div style={{ position: "sticky", top: 0, alignSelf: "start" }}>
              <div className="muted" style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 12, textAlign: "center" }}>Live preview · as it looks on a phone</div>
              <Preview a={editing} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
