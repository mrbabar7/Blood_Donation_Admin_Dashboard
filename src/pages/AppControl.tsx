import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useRealtime } from "../context/RealtimeContext";
import { Empty, Field, PageHeader, SkeletonRows, Switch, Tabs, useLoad } from "../ui/kit";
import { Modal, useConfirm, useToast } from "../ui/overlays";
import Icon from "../ui/Icon";
import { errMsg, timeAgo } from "../ui/format";

// Same rule as the server (PlatformSettings.minRequestActionVersion).
const REQUEST_VERSION_RE = /^$|^\d{1,4}(\.\d{1,4}){0,3}$/;

type Flag = { _id: string; key: string; label: string; status: "ga" | "beta" | "internal" | "off"; rolloutPercent: number; updatedAt?: string };

// What each built-in switch does in the mobile app.
const KNOWN: Record<string, string> = {
  video_calling: "Voice & video call buttons in chat and the call screen.",
  voice_calling: "Voice & video call buttons in chat and the call screen.",
  live_location_search: "“Near me” live-location donor search.",
  directory_registration: "New organisation registrations (hospitals, banks, NGOs, ambulances).",
  donor_card_share: "Sharing the digital donor card as an image.",
  map_location_picker: "Map pin picker when posting an emergency request.",
};
const STATUS_HELP: Record<string, string> = { ga: "On for everyone", beta: "On for the rollout % only", internal: "Staff testing only", off: "Off for everyone" };

export default function AppControl() {
  const { hasPermission } = useAdminAuth();
  const [params, setParams] = useSearchParams();
  const tab = ((t) => (t === "config" || t === "community" ? t : "flags"))(params.get("tab")) as "flags" | "config" | "community";
  const canEdit = hasPermission("edit_settings");
  return (
    <div>
      <PageHeader title="App control" subtitle="Change how the live app behaves without releasing an update: switch features on or off, pause the app for maintenance, and set the version it must run." />
      <Tabs<"flags" | "config" | "community"> value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} items={[{ key: "flags", label: "Feature switches", icon: "toggle" }, { key: "community", label: "Community", icon: "heart" }, { key: "config", label: "Maintenance & contact", icon: "wrench" }]} />
      {!canEdit && <div className="card" style={{ marginBottom: 14, padding: 14, background: "var(--surface-alt)" }}><span className="muted"><Icon name="lock" size={14} /> You can view these settings but not change them.</span></div>}
      {tab === "flags" ? <Flags canEdit={canEdit} /> : tab === "community" ? <CommunityControls canEdit={canEdit} /> : <Config canEdit={canEdit} />}
    </div>
  );
}

/* ----------------------------- Feature switches ----------------------------- */
function Flags({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const { confirm } = useConfirm();
  const list = useLoad<Flag[]>(() => adminApi.listFeatureFlags().then((r) => r.data.flags), []);
  const [adding, setAdding] = useState(false);
  const [nk, setNk] = useState(""); const [nl, setNl] = useState("");
  const [busyKey, setBusyKey] = useState("");

  const save = async (f: { key: string; label: string; status: string; rolloutPercent: number }) => {
    setBusyKey(f.key);
    try { await adminApi.upsertFeatureFlag(f); list.reload(); } catch (e) { toast.error(errMsg(e)); } finally { setBusyKey(""); }
  };
  const del = async (f: Flag) => { if (await confirm({ title: `Delete “${f.label}”?`, message: "The app treats an unknown switch as ON, so deleting a switch turns that feature on for everyone.", confirmLabel: "Delete", danger: true })) { try { await adminApi.deleteFeatureFlag(f._id); list.reload(); } catch (e) { toast.error(errMsg(e)); } } };
  const create = async () => {
    const key = nk.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_");
    if (!key || !nl.trim()) return;
    await save({ key, label: nl.trim(), status: "internal", rolloutPercent: 0 });
    setAdding(false); setNk(""); setNl(""); toast.success("Switch created (internal only)");
  };

  return (
    <div>
      <div className="toolbar"><span className="muted">The app checks these when it opens and whenever a screen loads. Changes apply on the next check — no release needed.</span><div className="spacer" />{canEdit && <button className="btn btn-outline" onClick={() => setAdding(true)}><Icon name="plus" size={16} />New switch</button>}</div>
      <div className="card card-flush">
        {list.loading && !list.data ? <SkeletonRows rows={5} cols={4} /> : list.error ? <Empty icon="alert" title="Couldn't load switches" hint={list.error} /> : !list.data || list.data.length === 0 ? <Empty icon="toggle" title="No switches yet" /> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Feature</th><th>State</th><th style={{ width: 240 }}>Rollout (beta)</th><th>Updated</th><th /></tr></thead>
            <tbody>{list.data.map((f) => (
              <tr key={f._id}>
                <td><div style={{ fontWeight: 600 }}>{f.label}</div><div className="faint" style={{ fontSize: 12 }}><code>{f.key}</code>{KNOWN[f.key] ? ` · ${KNOWN[f.key]}` : ""}</div></td>
                <td>
                  <select className="select" style={{ width: 130, height: 32 }} disabled={!canEdit || busyKey === f.key} value={f.status} onChange={(e) => save({ key: f.key, label: f.label, status: e.target.value, rolloutPercent: e.target.value === "ga" ? 100 : f.rolloutPercent })}>
                    <option value="ga">On · everyone</option><option value="beta">Beta</option><option value="internal">Internal</option><option value="off">Off</option>
                  </select>
                  <div className="faint" style={{ fontSize: 11.5, marginTop: 3 }}>{STATUS_HELP[f.status]}</div>
                </td>
                <td>
                  {f.status === "beta" ? (
                    <RolloutSlider value={f.rolloutPercent} disabled={!canEdit} onCommit={(v) => save({ key: f.key, label: f.label, status: f.status, rolloutPercent: v })} />
                  ) : <span className="faint">—</span>}
                </td>
                <td className="muted">{timeAgo(f.updatedAt)}</td>
                <td style={{ textAlign: "right" }}>{canEdit && <button className="btn btn-ghost btn-icon btn-sm" onClick={() => del(f)} aria-label="Delete"><Icon name="trash" size={15} /></button>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>

      <Modal open={adding} title="New feature switch" onClose={() => setAdding(false)} footer={<><button className="btn btn-outline" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary" disabled={!nk.trim() || !nl.trim()} onClick={create}>Create</button></>}>
        <div style={{ display: "grid", gap: 12 }}>
          <Field label="Name"><input className="input" value={nl} onChange={(e) => setNl(e.target.value)} placeholder="Blood drive calendar" /></Field>
          <Field label="Key" hint="What the app code looks up. Letters, numbers and underscores."><input className="input" value={nk} onChange={(e) => setNk(e.target.value)} placeholder="blood_drive_calendar" /></Field>
          <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>A switch only does something once the app's code checks its key. New switches start as Internal.</p>
        </div>
      </Modal>
    </div>
  );
}

// Local value while dragging; one save when the pointer / key is released.
function RolloutSlider({ value, disabled, onCommit }: { value: number; disabled: boolean; onCommit: (v: number) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  const commit = () => { if (v !== value) onCommit(v); };
  return (
    <div className="row" style={{ gap: 10 }}>
      <input type="range" min={0} max={100} step={5} value={v} disabled={disabled} style={{ flex: 1, accentColor: "var(--crimson)" }} aria-label="Rollout percent"
        onChange={(e) => setV(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
      <span className="num" style={{ width: 40, textAlign: "right" }}>{v}%</span>
    </div>
  );
}

/* ----------------------------- Maintenance & contact ----------------------------- */
function Config({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const { confirm } = useConfirm();
  const { refreshLive } = useRealtime();
  const load = useLoad<any>(() => adminApi.getSettings().then((r) => r.data.settings), []);
  const [s, setS] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (load.data) setS({ ...load.data }); }, [load.data]);

  if (load.loading && !s) return <div className="card"><SkeletonRows rows={6} cols={2} /></div>;
  if (!s) return <div className="card"><Empty icon="alert" title="Couldn't load settings" hint={load.error} /></div>;
  const set = (patch: Record<string, any>) => setS((p: any) => ({ ...p, ...patch }));
  const dirty = JSON.stringify(s) !== JSON.stringify(load.data);

  const save = async () => {
    const turningOn = s.maintenanceMode && !load.data.maintenanceMode;
    if (turningOn && !(await confirm({ title: "Pause the app for everyone?", message: "While maintenance mode is on, every request from the app is refused with your message. The admin dashboard keeps working. Turn it off here to resume.", confirmLabel: "Turn maintenance ON", danger: true }))) return;
    setSaving(true);
    try {
      const keys = ["maintenanceMode", "maintenanceMessage", "minAppVersion", "latestAppVersion", "forceUpdate", "minRequestActionVersion", "appStoreUrl", "playStoreUrl", "supportEmail", "supportPhone", "supportHours", "emergencyHelpline", "supportChatEnabled", "supportCallsEnabled"];
      const patch: Record<string, any> = {};
      keys.forEach((k) => { patch[k] = s[k]; });
      if (!REQUEST_VERSION_RE.test(patch.minRequestActionVersion || "")) { toast.error("Minimum version for blood request actions must look like 1.4.0, or be empty."); return; }
      await adminApi.updateSettings(patch);
      toast.success("Saved"); load.reload(); refreshLive();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <div style={{ display: "grid", gap: 16, maxWidth: 860 }}>
      <div className="card" style={{ borderColor: s.maintenanceMode ? "var(--crimson)" : undefined }}>
        <div className="row" style={{ gap: 14 }}>
          <span style={{ width: 40, height: 40, borderRadius: 12, background: s.maintenanceMode ? "var(--crimson-soft)" : "var(--surface-alt)", color: s.maintenanceMode ? "var(--crimson)" : "var(--text-secondary)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Icon name="wrench" size={20} /></span>
          <div style={{ flex: 1 }}><h2 className="card-title">Maintenance mode</h2><div className="muted" style={{ fontSize: 13 }}>Pauses the whole app while you upgrade servers or fix an incident.</div></div>
          <Switch checked={!!s.maintenanceMode} onChange={(v) => set({ maintenanceMode: v })} disabled={!canEdit} label="Maintenance mode" />
        </div>
        <div style={{ marginTop: 14 }}><Field label="Message users see"><textarea className="textarea" rows={2} maxLength={300} disabled={!canEdit} value={s.maintenanceMessage || ""} onChange={(e) => set({ maintenanceMessage: e.target.value })} /></Field></div>
      </div>

      <div className="card">
        <h2 className="card-title" style={{ marginBottom: 4 }}>App version</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Published at the public <code>/app-config</code> endpoint so the app can ask users to update.</p>
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label="Minimum supported version"><input className="input" disabled={!canEdit} value={s.minAppVersion || ""} placeholder="1.4.0" onChange={(e) => set({ minAppVersion: e.target.value })} /></Field>
          <Field label="Latest version"><input className="input" disabled={!canEdit} value={s.latestAppVersion || ""} placeholder="1.6.2" onChange={(e) => set({ latestAppVersion: e.target.value })} /></Field>
          <Field label="App Store link"><input className="input" disabled={!canEdit} value={s.appStoreUrl || ""} onChange={(e) => set({ appStoreUrl: e.target.value })} /></Field>
          <Field label="Google Play link"><input className="input" disabled={!canEdit} value={s.playStoreUrl || ""} onChange={(e) => set({ playStoreUrl: e.target.value })} /></Field>
        </div>
        <div className="row" style={{ marginTop: 12 }}><Switch checked={!!s.forceUpdate} onChange={(v) => set({ forceUpdate: v })} disabled={!canEdit} label="Force update" /><span>Block older versions until they update</span></div>
        <div style={{ marginTop: 14 }}>
          <Field label="Minimum version for blood request actions">
            <input className="input" disabled={!canEdit} value={s.minRequestActionVersion || ""} placeholder="Off (leave empty)" onChange={(e) => set({ minRequestActionVersion: e.target.value.trim() })} />
          </Field>
          {!REQUEST_VERSION_RE.test(s.minRequestActionVersion || "") && <div style={{ color: "var(--crimson)", fontSize: 12, marginTop: 4 }}>Use numbers separated by dots, for example 1.4.0, or leave it empty.</div>}
          <p className="muted" style={{ margin: "6px 0 0", fontSize: 12 }}>
            Enforced by the server on Android and iOS. Builds older than this cannot send, accept, cancel, hide or update blood requests and are asked to update using the store links above. Viewing requests still works. App builds released before this setting existed do not report their version, so any value here also blocks them. Leave empty to turn it off.
          </p>
        </div>
      </div>

      <div className="card">
        <h2 className="card-title" style={{ marginBottom: 12 }}>Support & contact</h2>
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label="Support email"><input className="input" disabled={!canEdit} value={s.supportEmail || ""} onChange={(e) => set({ supportEmail: e.target.value })} /></Field>
          <Field label="Support phone"><input className="input" disabled={!canEdit} value={s.supportPhone || ""} onChange={(e) => set({ supportPhone: e.target.value })} /></Field>
          <Field label="Support hours"><input className="input" disabled={!canEdit} value={s.supportHours || ""} placeholder="Mon–Sat, 9am–9pm" onChange={(e) => set({ supportHours: e.target.value })} /></Field>
          <Field label="Emergency helpline"><input className="input" disabled={!canEdit} value={s.emergencyHelpline || ""} onChange={(e) => set({ emergencyHelpline: e.target.value })} /></Field>
        </div>
        <div className="row" style={{ marginTop: 14 }}><Switch checked={s.supportCallsEnabled !== false} onChange={(v) => set({ supportCallsEnabled: v })} disabled={!canEdit} label="Support calls" /><div><div>In-app “Call support”</div><div className="faint" style={{ fontSize: 12.5 }}>Lets users ring your team from the app. Callers are told when no agent is available.</div></div></div>
        <div className="row" style={{ marginTop: 14 }}><Switch checked={s.supportChatEnabled !== false} onChange={(v) => set({ supportChatEnabled: v })} disabled={!canEdit} label="Support chat" /><div><div>In-app “Chat with support”</div><div className="faint" style={{ fontSize: 12.5 }}>Turn off when nobody is available to answer — users are told to try later.</div></div></div>
      </div>

      {canEdit && <div className="row" style={{ position: "sticky", bottom: 0, padding: "12px 0", background: "linear-gradient(transparent, var(--bg) 40%)" }}>
        <div className="spacer" />{dirty && <button className="btn btn-outline" onClick={() => setS({ ...load.data })}>Discard</button>}
        <button className="btn btn-primary" disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : "Save changes"}</button>
      </div>}
    </div>
  );
}

/* ----------------------------- Community controls ----------------------------- */
// Reviews and "Our Heroes" visibility. The app (and the API) read these straight away — no release needed.
function CommunityControls({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const load = useLoad<any>(() => adminApi.getSettings().then((r) => r.data.settings), []);
  const [busy, setBusy] = useState("");
  if (load.loading && !load.data) return <div className="card"><SkeletonRows rows={4} cols={2} /></div>;
  if (!load.data) return <div className="card"><Empty icon="alert" title="Couldn't load settings" hint={load.error} /></div>;
  const s = load.data;
  const set = async (key: string, value: boolean) => {
    setBusy(key);
    try { await adminApi.updateSettings({ [key]: value }); toast.success("Saved — live in the app now"); load.reload(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(""); }
  };
  const Item = ({ k, on, title, hint }: { k: string; on: boolean; title: string; hint: string }) => (
    <div className="row" style={{ padding: "14px 0", borderBottom: "1px solid var(--border)", gap: 14 }}>
      <Switch checked={on} onChange={(v) => set(k, v)} disabled={!canEdit || busy === k} label={title} />
      <div style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>{title}</div><div className="faint" style={{ fontSize: 12.5 }}>{hint}</div></div>
    </div>
  );
  return (
    <div className="card" style={{ maxWidth: 860 }}>
      <h2 className="card-title" style={{ marginBottom: 2 }}>Community</h2>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Control the parts of the app that are about trust and recognition. Day-to-day work happens under Community and Content.</p>
      <Item k="reviewsEnabled" on={s.reviewsEnabled !== false} title="Customers can post reviews" hint="Off = the app refuses new reviews. Existing reviews stay visible." />
      <Item k="reviewsRequireApproval" on={!!s.reviewsRequireApproval} title="Approve reviews before they appear" hint="On = every new or edited review waits in Content › Reviews until a moderator approves it (the customer is told either way)." />
      <Item k="heroesEnabled" on={s.heroesEnabled !== false} title="Show “Our Heroes” in the app" hint="Off = the heroes list comes back empty for the app. Admins still see and manage every hero here." />
    </div>
  );
}

