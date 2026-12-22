import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import { Empty, PageHeader, Pager, SearchInput, SkeletonRows, Tabs, useDebounced, useLoad } from "../ui/kit";
import { Drawer, useConfirm, useToast } from "../ui/overlays";
import Icon from "../ui/Icon";
import { errMsg, fmtDate } from "../ui/format";

const TYPES: Record<string, { title: string; singular: string; icon: string }> = {
  bloodbanks: { title: "Blood banks", singular: "blood bank", icon: "drop" },
  hospitals: { title: "Hospitals", singular: "hospital", icon: "hospital" },
  ambulances: { title: "Ambulances", singular: "ambulance service", icon: "truck" },
};
const HIDDEN = new Set(["_id", "__v", "user", "userId", "createdAt", "updatedAt", "isSuspended", "suspendReason", "suspendedAt", "formType", "password", "archived"]);

type Entry = Record<string, any> & { _id: string; name?: string; isVerified?: boolean; isSuspended?: boolean };
type FieldDef = { path: string; value: any; kind: "text" | "longtext" | "number" | "bool" | "list" | "readonly" };

// Builds an editor form from the real document, so every field of every directory type is editable
// without hard-coding each schema.
function fieldsOf(doc: Record<string, any>): FieldDef[] {
  const out: FieldDef[] = [];
  const walk = (obj: Record<string, any>, prefix: string, depth: number) => {
    Object.keys(obj).forEach((k) => {
      if (!prefix && HIDDEN.has(k)) return;
      const v = obj[k]; const path = prefix ? `${prefix}.${k}` : k;
      if (v === null || v === undefined) out.push({ path, value: "", kind: "text" });
      else if (typeof v === "boolean") out.push({ path, value: v, kind: "bool" });
      else if (typeof v === "number") out.push({ path, value: v, kind: "number" });
      else if (typeof v === "string") out.push({ path, value: v, kind: v.length > 90 || k.toLowerCase().includes("description") ? "longtext" : "text" });
      else if (Array.isArray(v)) out.push(v.every((x) => typeof x === "string" || typeof x === "number") ? { path, value: v.join(", "), kind: "list" } : { path, value: `${v.length} item(s)`, kind: "readonly" });
      else if (typeof v === "object" && depth < 2 && !(v as any).$date && !("coordinates" in v)) walk(v, path, depth + 1);
      else out.push({ path, value: "(complex data)", kind: "readonly" });
    });
  };
  walk(doc, "", 0);
  return out;
}
const label = (p: string) => p.split(".").map((s) => s.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())).join(" › ");

export default function DirectoryManagement() {
  const { type = "hospitals" } = useParams<{ type: string }>();
  const meta = TYPES[type] || { title: "Directory", singular: "listing", icon: "building" };
  const { hasPermission } = useAdminAuth();
  const canManage = hasPermission("manage_directories");
  const toast = useToast();
  const { confirm, prompt } = useConfirm();

  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("newest");
  const dq = useDebounced(q, 300);
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => { setPage(1); setSel([]); }, [status, dq, sort, type]);
  useEffect(() => { setStatus("all"); setQ(""); }, [type]);

  const list = useLoad<any>(() => adminApi.listDirectory(type, { search: dq || undefined, status, sort, page, limit: 15 }).then((r) => r.data), [type, dq, status, sort, page]);
  const d = list.data;
  const entries: Entry[] = d?.data || [];
  const allOnPage = entries.length > 0 && entries.every((e) => sel.includes(e._id));

  const run = async (fn: () => Promise<any>, ok: string) => { try { await fn(); toast.success(ok); list.reload(); } catch (e) { toast.error(errMsg(e)); } };
  const suspend = async (e: Entry) => { const reason = await prompt({ title: `Suspend ${e.name}?`, message: "It disappears from the app right away and the owner is notified.", confirmLabel: "Suspend", danger: true, reasonLabel: "Reason (shown to the owner)" }); if (reason) run(() => adminApi.suspendDirectoryEntry(type, e._id, reason), "Suspended"); };
  const del = async (e: Entry) => { if (await confirm({ title: `Delete ${e.name}?`, message: "This permanently removes the listing. Suspending hides it without deleting.", confirmLabel: "Delete", danger: true })) run(() => adminApi.deleteDirectoryEntry(type, e._id), "Deleted"); };
  const bulk = async (action: string) => {
    let reason: string | undefined;
    if (action === "suspend") { const r = await prompt({ title: `Suspend ${sel.length} listing(s)?`, confirmLabel: "Suspend all", danger: true, reasonLabel: "Reason" }); if (!r) return; reason = r; }
    else if (action === "delete" && !(await confirm({ title: `Permanently delete ${sel.length} listing(s)?`, confirmLabel: "Delete all", danger: true }))) return;
    await run(() => adminApi.bulkDirectory(type, { ids: sel, action, reason }), "Done"); setSel([]);
  };

  const state = (e: Entry) => (e.isSuspended ? { t: "Suspended", c: "badge-coral" } : e.isVerified ? { t: "Verified", c: "badge-success" } : { t: "Pending", c: "badge-amber" });
  const cityOf = (e: Entry) => e.addressDetails?.city || e.city || e.district || "";

  return (
    <div>
      <PageHeader title={meta.title} subtitle={`Review, edit, suspend or remove every ${meta.singular} listed in the app.`} />
      {type === "bloodbanks" && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="row" style={{ gap: 8, alignItems: "flex-start" }}><Icon name="info" size={16} />
            <div style={{ fontSize: 13.5 }}>
              Only blood banks approved in <Link to="/organization-applications">Organization applications</Link> are shown in the app and take reservations.
              Listings from the old form stay hidden until the owner registers again; they can't be verified here. Suspend or reinstate a verified blood bank from its application.
            </div>
          </div>
        </div>
      )}
      <Tabs value={status} onChange={setStatus} items={[
        { key: "all", label: "All", count: d?.counts?.total }, { key: "verified", label: "Verified", count: d?.counts?.verified },
        { key: "pending", label: "Pending review", count: d?.counts?.pending, hot: true }, { key: "suspended", label: "Suspended", count: d?.counts?.suspended },
      ]} />
      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Name, address, phone or email" width={300} />
        <select className="select" style={{ width: 150 }} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name A–Z</option></select>
        <div className="spacer" />
        {canManage && sel.length > 0 && (
          <div className="row" style={{ gap: 6 }}>
            <span className="muted">{sel.length} selected</span>
            <button className="btn btn-outline btn-sm" onClick={() => bulk("verify")}><Icon name="check" size={14} />Verify</button>
            <button className="btn btn-outline btn-sm" onClick={() => bulk("restore")}><Icon name="unlock" size={14} />Restore</button>
            <button className="btn btn-danger btn-sm" onClick={() => bulk("suspend")}><Icon name="ban" size={14} />Suspend</button>
            <button className="btn btn-danger btn-sm" onClick={() => bulk("delete")}><Icon name="trash" size={14} />Delete</button>
          </div>
        )}
      </div>

      <div className="card card-flush">
        {list.loading && !d ? <SkeletonRows rows={7} cols={5} /> : list.error ? <Empty icon="alert" title={`Couldn't load ${meta.title.toLowerCase()}`} hint={list.error} action={<button className="btn btn-outline" onClick={list.reload}>Try again</button>} />
          : entries.length === 0 ? <Empty icon={meta.icon} title="Nothing here" hint="No listings match these filters." />
          : (
            <>
              <div className="table-wrap"><table>
                <thead><tr>
                  {canManage && <th style={{ width: 36 }}><input type="checkbox" aria-label="Select all" checked={allOnPage} onChange={() => setSel(allOnPage ? sel.filter((id) => !entries.some((e) => e._id === id)) : [...new Set([...sel, ...entries.map((e) => e._id)])])} style={{ accentColor: "var(--crimson)" }} /></th>}
                  <th>Name</th><th>Contact</th><th>City</th><th>Status</th><th>Added</th><th /></tr></thead>
                <tbody>{entries.map((e) => { const st = state(e); return (
                  <tr key={e._id}>
                    {canManage && <td><input type="checkbox" aria-label={`Select ${e.name}`} checked={sel.includes(e._id)} onChange={() => setSel((s) => (s.includes(e._id) ? s.filter((x) => x !== e._id) : [...s, e._id]))} style={{ accentColor: "var(--crimson)" }} /></td>}
                    <td style={{ cursor: "pointer" }} onClick={() => setOpenId(e._id)}><div style={{ fontWeight: 600 }}>{e.name}</div><div className="faint truncate" style={{ fontSize: 12.5, maxWidth: 280 }}>{e.address}</div></td>
                    <td className="muted" style={{ fontSize: 13 }}>{e.phone || e.contact || "—"}<div className="faint">{e.email}</div></td>
                    <td className="muted">{cityOf(e) || "—"}</td>
                    <td><span className={`badge ${st.c}`}>{st.t}</span>{e.isSuspended && e.suspendReason && <div className="faint truncate" style={{ fontSize: 11.5, maxWidth: 160 }} title={e.suspendReason}>{e.suspendReason}</div>}</td>
                    <td className="muted">{fmtDate(e.createdAt)}</td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setOpenId(e._id)} aria-label="View and edit"><Icon name="edit" size={15} /></button>
                      {canManage && !e.isVerified && !e.isSuspended && <button className="btn btn-ghost btn-icon btn-sm" onClick={() => run(() => adminApi.updateDirectoryEntry(type, e._id, { isVerified: true }), "Approved")} aria-label="Approve" title="Approve"><Icon name="check" size={15} /></button>}
                      {canManage && (e.isSuspended ? <button className="btn btn-ghost btn-icon btn-sm" onClick={() => run(() => adminApi.restoreDirectoryEntry(type, e._id), "Restored")} aria-label="Restore" title="Restore"><Icon name="unlock" size={15} /></button> : <button className="btn btn-ghost btn-icon btn-sm" onClick={() => suspend(e)} aria-label="Suspend" title="Suspend"><Icon name="ban" size={15} /></button>)}
                      {canManage && <button className="btn btn-ghost btn-icon btn-sm" onClick={() => del(e)} aria-label="Delete" title="Delete"><Icon name="trash" size={15} /></button>}
                    </td>
                  </tr>
                ); })}</tbody>
              </table></div>
              <Pager page={d.pagination.currentPage} totalPages={d.pagination.totalPages} total={d.pagination.total} onPage={setPage} />
            </>
          )}
      </div>
      <EntryDrawer type={type} id={openId} canManage={canManage} onClose={() => setOpenId(null)} onChanged={list.reload} />
    </div>
  );
}

function EntryDrawer({ type, id, canManage, onClose, onChanged }: { type: string; id: string | null; canManage: boolean; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const detail = useLoad<Entry | null>(() => (id ? adminApi.getDirectoryEntry(type, id).then((r) => r.data.data) : Promise.resolve(null)), [type, id]);
  const [vals, setVals] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const doc = detail.data;
  const fields = useMemo(() => (doc ? fieldsOf(doc) : []), [doc]);
  useEffect(() => { const v: Record<string, any> = {}; fields.forEach((f) => { v[f.path] = f.value; }); setVals(v); }, [fields]);
  if (!id) return null;

  const changed = fields.filter((f) => f.kind !== "readonly" && String(vals[f.path] ?? "") !== String(f.value ?? ""));
  const save = async () => {
    const payload: Record<string, any> = {};
    changed.forEach((f) => {
      const v = vals[f.path];
      payload[f.path] = f.kind === "number" ? Number(v) : f.kind === "list" ? String(v).split(",").map((x) => x.trim()).filter(Boolean) : v;
    });
    setSaving(true);
    try { await adminApi.updateDirectoryEntry(type, id, payload); toast.success("Saved"); detail.reload(); onChanged(); } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  return (
    <Drawer open title={doc?.name || "Listing"} subtitle={doc ? `${doc.isSuspended ? "Suspended" : doc.isVerified ? "Verified" : "Pending review"} · added ${fmtDate(doc.createdAt)}` : undefined} onClose={onClose}>
      {detail.loading && !doc ? <SkeletonRows rows={6} cols={2} /> : !doc ? <Empty icon="alert" title="Couldn't load this listing" hint={detail.error} /> : (
        <div style={{ display: "grid", gap: 14 }}>
          {doc.isSuspended && <div style={{ background: "var(--crimson-soft)", color: "var(--crimson)", borderRadius: 10, padding: "10px 14px", fontSize: 13.5 }}><strong>Suspended {fmtDate(doc.suspendedAt)}.</strong> {doc.suspendReason}</div>}
          {fields.map((f) => (
            <div className="field" key={f.path}>
              <label>{label(f.path)}</label>
              {f.kind === "bool" ? <label className="row" style={{ gap: 10 }}><input type="checkbox" disabled={!canManage} checked={!!vals[f.path]} onChange={(e) => setVals((v) => ({ ...v, [f.path]: e.target.checked }))} style={{ accentColor: "var(--crimson)" }} />{vals[f.path] ? "Yes" : "No"}</label>
                : f.kind === "longtext" ? <textarea className="textarea" rows={4} disabled={!canManage} value={vals[f.path] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [f.path]: e.target.value }))} />
                : f.kind === "readonly" ? <input className="input" disabled value={String(f.value)} />
                : <input className="input" type={f.kind === "number" ? "number" : "text"} disabled={!canManage} value={vals[f.path] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [f.path]: e.target.value }))} />}
              {f.kind === "list" && <span className="hint">Comma separated</span>}
            </div>
          ))}
          {canManage && <div className="row" style={{ position: "sticky", bottom: -20, background: "var(--surface)", padding: "12px 0" }}><div className="spacer" /><button className="btn btn-primary" disabled={changed.length === 0 || saving} onClick={save}>{saving ? "Saving…" : `Save ${changed.length || ""} change${changed.length === 1 ? "" : "s"}`}</button></div>}
        </div>
      )}
    </Drawer>
  );
}
