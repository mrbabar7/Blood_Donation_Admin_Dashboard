import React, { useState } from "react";
import { adminApi } from "../../api/admin";
import { Empty, Field, SkeletonRows, useLoad } from "../../ui/kit";
import { Modal, useToast } from "../../ui/overlays";
import Icon from "../../ui/Icon";
import { errMsg, timeAgo } from "../../ui/format";

type Page = { _id: string; slug: string; title: string; contentEn: string; contentUr?: string; updatedAt: string };

export default function PagesTab({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const list = useLoad<{ pages: Page[]; translationCoverage: number }>(() => adminApi.listPages().then((r) => r.data), []);
  const [editing, setEditing] = useState<Partial<Page> | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lang, setLang] = useState<"en" | "ur">("en");

  const open = (p?: Page) => { setIsNew(!p); setEditing(p ? { ...p } : { slug: "", title: "", contentEn: "", contentUr: "" }); setLang("en"); };
  const save = async () => {
    if (!editing) return;
    const slug = (editing.slug || "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
    if (!slug || !editing.title?.trim() || !editing.contentEn?.trim()) { toast.error("Slug, title and English content are required."); return; }
    setSaving(true);
    try {
      await adminApi.upsertPage(slug, { title: editing.title.trim(), contentEn: editing.contentEn, contentUr: editing.contentUr || "" });
      toast.success("Page published"); setEditing(null); list.reload(); onChanged();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };

  const pages = list.data?.pages || [];
  return (
    <div>
      <div className="toolbar">
        {list.data && <span className="badge badge-muted">Urdu coverage {list.data.translationCoverage}%</span>}
        <div className="spacer" />
        <button className="btn btn-primary" onClick={() => open()}><Icon name="plus" size={16} />New page</button>
      </div>
      <div className="card card-flush">
        {list.loading && !list.data ? <SkeletonRows rows={4} cols={4} /> : list.error ? <Empty icon="alert" title="Couldn't load pages" hint={list.error} /> : pages.length === 0 ? (
          <Empty icon="file" title="No pages yet" hint="Create Terms, Privacy Policy, About or FAQ pages the app can display." />
        ) : (
          <div className="table-wrap"><table>
            <thead><tr><th>Page</th><th>URL slug</th><th>Urdu</th><th>Updated</th><th /></tr></thead>
            <tbody>{pages.map((p) => (
              <tr key={p._id} className="clickable" onClick={() => open(p)}>
                <td style={{ fontWeight: 600 }}>{p.title}</td>
                <td><code>{p.slug}</code></td>
                <td>{p.contentUr && p.contentUr.trim() ? <span className="badge badge-success"><Icon name="check" size={12} />Translated</span> : <span className="badge badge-amber">Missing</span>}</td>
                <td className="muted">{timeAgo(p.updatedAt)}</td>
                <td style={{ textAlign: "right" }}><Icon name="edit" size={16} style={{ color: "var(--text-faint)" }} /></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>

      <Modal open={!!editing} wide title={isNew ? "New page" : `Edit “${editing?.title || ""}”`} onClose={() => setEditing(null)}
        footer={<><button className="btn btn-outline" onClick={() => setEditing(null)}>Cancel</button><button className="btn btn-primary" disabled={saving} onClick={save}>{saving ? "Publishing…" : "Publish changes"}</button></>}>
        {editing && (
          <div style={{ display: "grid", gap: 14 }}>
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Field label="Title"><input className="input" value={editing.title || ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></Field>
              <Field label="URL slug" hint={isNew ? "Lowercase letters, numbers and dashes" : "Fixed once created"}><input className="input" value={editing.slug || ""} disabled={!isNew} onChange={(e) => setEditing({ ...editing, slug: e.target.value })} placeholder="privacy-policy" /></Field>
            </div>
            <div className="seg" style={{ justifySelf: "start" }}>
              <button className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>English</button>
              <button className={lang === "ur" ? "on" : ""} onClick={() => setLang("ur")}>اردو Urdu</button>
            </div>
            {lang === "en"
              ? <textarea className="textarea" rows={14} value={editing.contentEn || ""} onChange={(e) => setEditing({ ...editing, contentEn: e.target.value })} placeholder="English content" />
              : <textarea className="textarea urdu" dir="rtl" rows={14} style={{ fontSize: 16 }} value={editing.contentUr || ""} onChange={(e) => setEditing({ ...editing, contentUr: e.target.value })} placeholder="اردو مواد یہاں لکھیں" />}
            <span className="hint faint" style={{ fontSize: 12 }}>{lang === "ur" && !(editing.contentUr || "").trim() ? "Leave empty to show the English text to Urdu users." : "Published instantly — app users see the new text the next time they open the page."}</span>
          </div>
        )}
      </Modal>
    </div>
  );
}
