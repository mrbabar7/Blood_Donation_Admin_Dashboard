import React, { useEffect, useRef, useState } from "react";
import { adminApi } from "../../api/admin";
import { API_URL } from "../../api/client";
import { Empty, Field, Pager, SearchInput, Segmented, Skeleton, Stat, Switch, useDebounced, useLoad } from "../../ui/kit";
import { useLiveRefresh } from "../../context/useLiveRefresh";
import { Modal, useConfirm, useToast } from "../../ui/overlays";
import Icon from "../../ui/Icon";
import { errMsg } from "../../ui/format";

type Hero = { _id: string; imageUrl: string; name: string; address: string; contact?: string; shortDescription: string; fullDescription: string; specialties: string[]; activities: string[]; isActive: boolean; isFeatured?: boolean; category?: string; sortOrder?: number };
const CATEGORIES: [string, string][] = [["", "No category"], ["charity", "Charity"], ["healthcare", "Healthcare"], ["hospitality", "Hospitality"], ["volunteer", "Volunteer"], ["donor", "Donor"], ["partner", "Partner"], ["other", "Other"]];
const catLabel = (c?: string) => CATEGORIES.find((x) => x[0] === (c || ""))?.[1] || "";
const BLANK: Partial<Hero> = { imageUrl: "", name: "", address: "", contact: "", shortDescription: "", fullDescription: "", specialties: [], activities: [], isActive: true, isFeatured: false, category: "" };
const src = (u: string) => (u && u.startsWith("/") ? `${API_URL}${u}` : u);
const csv = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export default function HeroesTab({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const { confirm } = useConfirm();
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 350);
  const [view, setView] = useState<"all" | "visible" | "hidden" | "featured">("all");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setPage(1); setSel([]); }, [dq, view, category]);
  const filtered = !!dq || view !== "all" || !!category;
  const list = useLoad<{ heroes: Hero[]; pagination: { total: number; totalPages: number } }>(
    () => adminApi.listHeroes({ limit: 50, page, search: dq || undefined, category: category || undefined, isActive: view === "visible" ? true : view === "hidden" ? false : undefined, featured: view === "featured" ? true : undefined }).then((r) => ({ heroes: r.data.heroes, pagination: r.data.pagination })),
    [dq, view, category, page]);
  const stats = useLoad<any>(() => adminApi.heroStats().then((r) => r.data.stats), []);
  const refresh = () => { list.reload(); stats.reload(); onChanged(); };
  useLiveRefresh("heroes", refresh);
  const heroes = list.data?.heroes || [];
  const canReorder = !filtered && !!list.data && list.data.pagination.totalPages <= 1 && heroes.length > 1;
  const [editing, setEditing] = useState<Partial<Hero> | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [specText, setSpecText] = useState("");
  const [actText, setActText] = useState("");

  const open = (h?: Hero) => { const v = h ? { ...h } : { ...BLANK }; setEditing(v); setSpecText((v.specialties || []).join(", ")); setActText((v.activities || []).join(", ")); };
  const upload = async (f?: File | null) => {
    if (!f) return;
    setUploading(true);
    try { const r = await adminApi.uploadHeroImage(f); setEditing((e) => ({ ...(e || {}), imageUrl: r.data.url })); } catch (e) { toast.error(errMsg(e, "Upload failed")); } finally { setUploading(false); }
  };
  const save = async () => {
    if (!editing) return;
    const e = editing;
    if (!e.name?.trim() || !e.address?.trim() || !e.shortDescription?.trim() || !e.fullDescription?.trim() || !e.imageUrl) { toast.error("Photo, name, address and both descriptions are required."); return; }
    setSaving(true);
    try {
      const body = { imageUrl: e.imageUrl, name: e.name.trim(), address: e.address.trim(), contact: e.contact || "", shortDescription: e.shortDescription.trim(), fullDescription: e.fullDescription.trim(), specialties: csv(specText), activities: csv(actText), isActive: !!e.isActive, isFeatured: !!e.isFeatured, category: e.category || "" };
      if (e._id) await adminApi.updateHero(e._id, body); else await adminApi.createHero(body);
      toast.success("Hero saved"); setEditing(null); refresh();
    } catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };
  const toggle = async (h: Hero) => { try { await adminApi.toggleHero(h._id); refresh(); } catch (e) { toast.error(errMsg(e)); } };
  const feature = async (h: Hero) => { try { await adminApi.featureHero(h._id, !h.isFeatured); toast.success(h.isFeatured ? "Removed from featured" : "Featured — shown first in the app"); refresh(); } catch (e) { toast.error(errMsg(e)); } };
  const move = async (i: number, dir: -1 | 1) => {
    const j = i + dir; if (j < 0 || j >= heroes.length) return;
    if (!!heroes[i].isFeatured !== !!heroes[j].isFeatured) { toast.info("Featured heroes always come before the others."); return; }
    const ids = heroes.map((h) => h._id); [ids[i], ids[j]] = [ids[j], ids[i]];
    setBusy(true); try { await adminApi.reorderHeroes(ids); refresh(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const bulk = async (action: string) => {
    if (action === "delete" && !(await confirm({ title: `Delete ${sel.length} hero${sel.length > 1 ? "es" : ""}?`, message: "This deletes the profiles and their photos permanently.", confirmLabel: "Delete", danger: true }))) return;
    setBusy(true); try { await adminApi.bulkHeroes(sel, action); toast.success("Done"); setSel([]); refresh(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const del = async (h: Hero) => { if (await confirm({ title: `Remove ${h.name}?`, message: "This deletes the hero profile permanently.", confirmLabel: "Delete", danger: true })) { try { await adminApi.deleteHero(h._id); refresh(); } catch (e) { toast.error(errMsg(e)); } } };

  return (
    <div>
      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", marginBottom: 14 }}>
        <Stat label="Heroes" value={stats.data ? stats.data.total : "—"} />
        <Stat label="Visible in the app" value={stats.data ? stats.data.active : "—"} />
        <Stat label="Featured" value={stats.data ? stats.data.featured : "—"} />
        <Stat label="Hidden" value={stats.data ? stats.data.hidden : "—"} />
      </div>
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Search name or address" />
        <Segmented<"all" | "visible" | "hidden" | "featured"> value={view} onChange={setView} items={[{ key: "all", label: "All" }, { key: "visible", label: "Visible" }, { key: "hidden", label: "Hidden" }, { key: "featured", label: "Featured" }]} />
        <select className="select" style={{ width: 150, height: 34 }} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category"><option value="">All categories</option>{CATEGORIES.filter((c) => c[0]).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <div className="spacer" /><button className="btn btn-primary" onClick={() => open()}><Icon name="plus" size={16} />Add hero</button>
      </div>
      <div className="faint" style={{ fontSize: 12.5, margin: "-4px 0 12px" }}>The “Our heroes” section in the app. Featured heroes are listed first{canReorder ? "; use the arrows to set the order." : filtered ? "; clear the filters to change the order." : "."}</div>
      {sel.length > 0 && (
        <div className="card row" style={{ marginBottom: 12, padding: "10px 14px", gap: 8, flexWrap: "wrap", background: "var(--surface-alt)" }}>
          <strong>{sel.length} selected</strong><div className="spacer" />
          <button className="btn btn-sm btn-outline" disabled={busy} onClick={() => bulk("activate")}><Icon name="eye" size={14} />Show</button>
          <button className="btn btn-sm btn-outline" disabled={busy} onClick={() => bulk("deactivate")}><Icon name="eyeoff" size={14} />Hide</button>
          <button className="btn btn-sm btn-outline" disabled={busy} onClick={() => bulk("feature")}><Icon name="star" size={14} />Feature</button>
          <button className="btn btn-sm btn-outline" disabled={busy} onClick={() => bulk("unfeature")}>Unfeature</button>
          <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => bulk("delete")}><Icon name="trash" size={14} />Delete</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setSel([])}>Clear</button>
        </div>
      )}
      {list.loading && !list.data ? <div className="grid" style={{ gridTemplateColumns: "repeat(4,1fr)" }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={230} r={14} />)}</div>
        : list.error ? <div className="card"><Empty icon="alert" title="Couldn't load heroes" hint={list.error} /></div>
        : !list.data || heroes.length === 0 ? <div className="card"><Empty icon="heart" title={filtered ? "No heroes match" : "No heroes yet"} hint={filtered ? "Try clearing the search or filters." : "Feature a donor community, volunteer group or partner."} action={filtered ? undefined : <button className="btn btn-primary" onClick={() => open()}>Add the first hero</button>} /></div>
        : (
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}>
            {heroes.map((h, i) => (
              <div key={h._id} className="card card-flush" style={{ opacity: h.isActive ? 1 : 0.6 }}>
                <div style={{ height: 130, background: `var(--surface-hover) url(${src(h.imageUrl)}) center/cover`, position: "relative" }}>
                  <input type="checkbox" style={{ position: "absolute", top: 10, left: 10, width: 18, height: 18 }} checked={sel.includes(h._id)} onChange={() => setSel((p) => (p.includes(h._id) ? p.filter((x) => x !== h._id) : [...p, h._id]))} aria-label={`Select ${h.name}`} />
                  {h.isFeatured && <span className="badge badge-amber" style={{ position: "absolute", top: 8, right: 8 }}><Icon name="star" size={11} style={{ fill: "currentColor" }} /> Featured</span>}
                </div>
                <div style={{ padding: 14 }}>
                  <div className="truncate" style={{ fontWeight: 600 }}>{h.name}</div>
                  {h.category ? <div className="faint" style={{ fontSize: 11.5 }}>{catLabel(h.category)}</div> : null}
                  <div className="muted" style={{ fontSize: 12.5, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", minHeight: 34 }}>{h.shortDescription}</div>
                  <div className="row" style={{ marginTop: 10 }}>
                    <Switch checked={h.isActive} onChange={() => toggle(h)} label="Visible" /><span className="faint" style={{ fontSize: 12 }}>{h.isActive ? "Visible" : "Hidden"}</span><div className="spacer" />
                    {canReorder && <><button className="btn btn-ghost btn-icon btn-sm" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label="Move earlier"><Icon name="chevup" size={15} /></button><button className="btn btn-ghost btn-icon btn-sm" disabled={busy || i === heroes.length - 1} onClick={() => move(i, 1)} aria-label="Move later"><Icon name="chevdown" size={15} /></button></>}
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => feature(h)} aria-label={h.isFeatured ? "Remove from featured" : "Feature"} title={h.isFeatured ? "Remove from featured" : "Feature this hero"}><Icon name="star" size={15} style={{ fill: h.isFeatured ? "var(--amber)" : "none", color: h.isFeatured ? "var(--amber)" : undefined }} /></button>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => open(h)} aria-label="Edit"><Icon name="edit" size={15} /></button>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => del(h)} aria-label="Delete"><Icon name="trash" size={15} /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

      {list.data && list.data.pagination.totalPages > 1 && <div className="card card-flush" style={{ marginTop: 14 }}><Pager page={page} totalPages={list.data.pagination.totalPages} total={list.data.pagination.total} onPage={setPage} /></div>}

      <Modal open={!!editing} wide title={editing?._id ? "Edit hero" : "Add hero"} onClose={() => setEditing(null)}
        footer={<><button className="btn btn-outline" onClick={() => setEditing(null)}>Cancel</button><button className="btn btn-primary" disabled={saving || uploading} onClick={save}>{saving ? "Saving…" : "Save hero"}</button></>}>
        {editing && (
          <div style={{ display: "grid", gap: 12 }}>
            <div className="row" style={{ gap: 14, alignItems: "flex-start" }}>
              <div style={{ width: 120, height: 90, borderRadius: 12, background: `var(--surface-hover) ${editing.imageUrl ? `url(${src(editing.imageUrl)})` : ""} center/cover`, flex: "none", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-faint)" }}>{!editing.imageUrl && <Icon name="image" size={26} />}</div>
              <div>
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
                <button className="btn btn-outline btn-sm" disabled={uploading} onClick={() => fileRef.current?.click()}><Icon name="upload" size={15} />{uploading ? "Uploading…" : editing.imageUrl ? "Replace photo" : "Upload photo"}</button>
                <div className="faint" style={{ fontSize: 12, marginTop: 6 }}>JPG or PNG. A wide photo looks best.</div>
              </div>
            </div>
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field label="Name"><input className="input" maxLength={120} value={editing.name || ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
              <Field label="Contact (optional)"><input className="input" maxLength={30} value={editing.contact || ""} onChange={(e) => setEditing({ ...editing, contact: e.target.value })} /></Field>
            </div>
            <Field label="Address"><input className="input" maxLength={250} value={editing.address || ""} onChange={(e) => setEditing({ ...editing, address: e.target.value })} /></Field>
            <Field label="Short description" hint="Shown on the card"><input className="input" maxLength={300} value={editing.shortDescription || ""} onChange={(e) => setEditing({ ...editing, shortDescription: e.target.value })} /></Field>
            <Field label="Full description"><textarea className="textarea" rows={5} maxLength={5000} value={editing.fullDescription || ""} onChange={(e) => setEditing({ ...editing, fullDescription: e.target.value })} /></Field>
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field label="Specialties" hint="Comma separated"><input className="input" value={specText} onChange={(e) => setSpecText(e.target.value)} /></Field>
              <Field label="Activities" hint="Comma separated"><input className="input" value={actText} onChange={(e) => setActText(e.target.value)} /></Field>
            </div>
            <Field label="Category" hint="Used to group and filter heroes"><select className="select" value={editing.category || ""} onChange={(e) => setEditing({ ...editing, category: e.target.value })}>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <div className="row"><Switch checked={!!editing.isActive} onChange={(v) => setEditing({ ...editing, isActive: v })} label="Visible" /><span>Visible in the app</span></div>
            <div className="row"><Switch checked={!!editing.isFeatured} onChange={(v) => setEditing({ ...editing, isFeatured: v })} label="Featured" /><span>Featured <span className="faint">(listed first in the app)</span></span></div>
          </div>
        )}
      </Modal>
    </div>
  );
}
