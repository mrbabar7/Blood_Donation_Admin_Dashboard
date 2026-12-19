import React, { useEffect, useState } from "react";
import { adminApi } from "../api/admin";

type Meta = { _id?: string; path: string; title: string; description: string; focusKeyword: string; canonicalUrl: string; indexable: boolean; includeInSitemap: boolean };

const blank: Meta = { path: "", title: "", description: "", focusKeyword: "", canonicalUrl: "", indexable: true, includeInSitemap: true };

export default function PageMetaEditor() {
  const [pages, setPages] = useState<Meta[]>([]);
  const [editing, setEditing] = useState<Meta | null>(null);
  const [saving, setSaving] = useState(false);

  const load = () => adminApi.listPageMeta().then((res) => setPages(res.data.pages));
  useEffect(() => { load(); }, []);

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await adminApi.upsertPageMeta(editing);
      setEditing(null);
      load();
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: Meta) => { if (p._id) { await adminApi.deletePageMeta(p._id); load(); } };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h1 style={{ margin: 0 }}>Page Meta Editor</h1>
        <button className="btn btn-primary" onClick={() => setEditing(blank)}>New page</button>
      </div>

      {editing ? (
        <div className="card">
          <label style={{ fontSize: 12, color: "var(--text-secondary)" }}>URL path</label>
          <input className="input" placeholder="/blood-banks/lahore" value={editing.path} onChange={(e) => setEditing({ ...editing, path: e.target.value })} style={{ margin: "6px 0 14px" }} />

          <label style={{ fontSize: 12, color: "var(--text-secondary)" }}>Meta title</label>
          <input className="input" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} style={{ margin: "6px 0 4px" }} />
          <div style={{ fontSize: 11, color: "var(--text-secondary)", marginBottom: 14 }}>{editing.title.length} / 60</div>

          <label style={{ fontSize: 12, color: "var(--text-secondary)" }}>Meta description</label>
          <textarea className="input" rows={2} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} style={{ margin: "6px 0 4px", resize: "vertical" }} />
          <div style={{ fontSize: 11, color: "var(--text-secondary)", marginBottom: 14 }}>{editing.description.length} / 160</div>

          <label style={{ fontSize: 12, color: "var(--text-secondary)" }}>Focus keyword</label>
          <input className="input" value={editing.focusKeyword} onChange={(e) => setEditing({ ...editing, focusKeyword: e.target.value })} style={{ margin: "6px 0 14px" }} />

          <label style={{ fontSize: 12, color: "var(--text-secondary)" }}>Canonical URL</label>
          <input className="input" value={editing.canonicalUrl} onChange={(e) => setEditing({ ...editing, canonicalUrl: e.target.value })} style={{ margin: "6px 0 14px" }} />

          <div style={{ display: "flex", gap: 20, marginBottom: 16 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input type="checkbox" checked={editing.indexable} onChange={(e) => setEditing({ ...editing, indexable: e.target.checked })} /> Allow indexing
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input type="checkbox" checked={editing.includeInSitemap} onChange={(e) => setEditing({ ...editing, includeInSitemap: e.target.checked })} /> Include in sitemap
            </label>
          </div>

          <div className="card" style={{ background: "var(--surface-alt)", marginBottom: 16 }}>
            <div style={{ fontSize: 11, color: "var(--teal-light)" }}>yourdomain.com › {editing.path}</div>
            <div style={{ color: "#8ab4f8", fontSize: 16, margin: "4px 0" }}>{editing.title || "Page title"}</div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{editing.description || "Meta description preview…"}</div>
          </div>

          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn btn-outline" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save changes"}</button>
          </div>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <table>
            <thead><tr><th>Path</th><th>Title</th><th>Indexable</th><th></th></tr></thead>
            <tbody>
              {pages.map((p) => (
                <tr key={p._id}>
                  <td>{p.path}</td>
                  <td>{p.title}</td>
                  <td>{p.indexable ? "Yes" : "No"}</td>
                  <td style={{ display: "flex", gap: 8 }}>
                    <button className="btn btn-ghost" onClick={() => setEditing(p)}>Edit</button>
                    <button className="btn btn-ghost" onClick={() => remove(p)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
