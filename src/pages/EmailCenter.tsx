import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import { Empty, Field, PageHeader, Pager, SearchInput, Segmented, SkeletonRows, Switch, Tabs, useDebounced, useLoad } from "../ui/kit";
import { useConfirm, useToast } from "../ui/overlays";
import Icon from "../ui/Icon";
import { errMsg, fmtDate, timeAgo } from "../ui/format";
import ExportButton from "../ui/ExportButton";

type TabKey = "smtp" | "templates" | "alerts" | "log";

export default function EmailCenter() {
  const { hasPermission } = useAdminAuth();
  const [params, setParams] = useSearchParams();
  const canSettings = hasPermission("edit_settings");
  const canTemplates = hasPermission("manage_content");
  const items: { key: TabKey; label: string; icon: string }[] = [];
  if (canSettings) items.push({ key: "smtp", label: "SMTP settings", icon: "mail" });
  if (canTemplates) items.push({ key: "templates", label: "Templates", icon: "file" });
  if (canSettings) items.push({ key: "alerts", label: "Staff alerts", icon: "bell" });
  if (canSettings) items.push({ key: "log", label: "Delivery log", icon: "history" });
  const wanted = params.get("tab") as TabKey | null;
  const tab: TabKey = items.find((i) => i.key === wanted)?.key || items[0]?.key || "templates";
  return (
    <div>
      <PageHeader title="Email center" subtitle="Set up the mail server, edit every email the app sends (English and Urdu), choose which staff get alerts, and check that messages are being delivered." />
      {items.length === 0 ? <div className="card"><Empty icon="lock" title="No access" hint="Your role can't manage email." /></div> : (
        <>
          <Tabs<TabKey> value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} items={items} />
          {tab === "smtp" && <SmtpTab />}
          {tab === "templates" && <TemplatesTab />}
          {tab === "alerts" && <AlertsTab />}
          {tab === "log" && <LogTab />}
        </>
      )}
    </div>
  );
}

/* ================================ SMTP ================================ */
const PRESETS: { name: string; host: string; port: number; secure: boolean; note: string }[] = [
  { name: "Gmail", host: "smtp.gmail.com", port: 587, secure: false, note: "Use an App Password (Google account → Security → 2-Step Verification → App passwords), not your normal password." },
  { name: "Outlook / Microsoft 365", host: "smtp.office365.com", port: 587, secure: false, note: "SMTP AUTH must be enabled for the mailbox." },
  { name: "Zoho", host: "smtp.zoho.com", port: 465, secure: true, note: "Use an app-specific password if two-factor is on." },
  { name: "Hostinger", host: "smtp.hostinger.com", port: 465, secure: true, note: "Use the full mailbox address as the username." },
  { name: "SendGrid", host: "smtp.sendgrid.net", port: 587, secure: false, note: "Username is the word apikey; the password is your API key." },
  { name: "Mailgun", host: "smtp.mailgun.org", port: 587, secure: false, note: "Use the SMTP credentials from your Mailgun domain." },
];
const BLANK = { useCustomSmtp: false, host: "", port: 587, secure: false, username: "", password: "", fromName: "", fromEmail: "", replyTo: "", tlsStrict: false, customerEmailsEnabled: true };

function SmtpTab() {
  const toast = useToast();
  const { admin } = useAdminAuth();
  const load = useLoad<any>(() => adminApi.getEmailSettings().then((r) => r.data), []);
  const [f, setF] = useState<any>(BLANK);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testTo, setTestTo] = useState("");
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!load.data) return;
    const s = load.data.settings;
    setF({ useCustomSmtp: !!s.useCustomSmtp, host: s.host || "", port: s.port || 587, secure: !!s.secure, username: s.username || "", password: "", fromName: s.fromName || "", fromEmail: s.fromEmail || "", replyTo: s.replyTo || "", tlsStrict: !!s.tlsStrict, customerEmailsEnabled: s.customerEmailsEnabled !== false });
  }, [load.data]);
  useEffect(() => { if (admin?.email && !testTo) setTestTo(admin.email); }, [admin]); // eslint-disable-line react-hooks/exhaustive-deps

  if (load.loading && !load.data) return <div className="card"><SkeletonRows rows={6} cols={2} /></div>;
  if (!load.data) return <div className="card"><Empty icon="alert" title="Couldn't load email settings" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} /></div>;

  const s = load.data.settings;
  const active = load.data.active;
  const set = (patch: Record<string, any>) => { setF((p: any) => ({ ...p, ...patch })); setResult(null); };
  const body = () => ({ ...f, port: Number(f.port) });
  const smtpPayload = () => (f.useCustomSmtp ? body() : { useCustomSmtp: false, customerEmailsEnabled: f.customerEmailsEnabled });

  const applyErrors = (e: any) => { const d = e?.response?.data; setErrors(d?.errors || {}); toast.error(d?.message || errMsg(e)); };
  const save = async () => {
    setBusy("save"); setErrors({});
    try { await adminApi.updateEmailSettings(smtpPayload()); toast.success("Email settings saved"); load.reload(); } catch (e) { applyErrors(e); } finally { setBusy(""); }
  };
  const test = async () => {
    setBusy("conn"); setErrors({}); setResult(null);
    try {
      const r = await adminApi.testSmtpConnection(f.useCustomSmtp ? body() : {});
      setResult({ ok: !!r.data.success, msg: r.data.message });
    } catch (e) { applyErrors(e); } finally { setBusy(""); }
  };
  const sendTest = async () => {
    setBusy("send"); setErrors({}); setResult(null);
    try {
      const r = await adminApi.sendSmtpTestEmail({ ...(f.useCustomSmtp ? body() : {}), to: testTo });
      setResult({ ok: !!r.data.success, msg: r.data.message }); load.reload();
    } catch (e) { applyErrors(e); } finally { setBusy(""); }
  };

  const hasPw = s.passwordSet;
  return (
    <div style={{ display: "grid", gap: 16, maxWidth: 860 }}>
      <div className="card row" style={{ gap: 14 }}>
        <span style={{ width: 40, height: 40, borderRadius: 12, background: active.configured ? "color-mix(in srgb, var(--success) 14%, transparent)" : "var(--crimson-soft)", color: active.configured ? "var(--success)" : "var(--crimson)", display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Icon name={active.configured ? "check" : "alert"} size={20} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600 }}>{active.configured ? `Emails are sent through ${active.host}:${active.port}` : "Email isn't configured — no emails can be sent"}</div>
          <div className="muted" style={{ fontSize: 13 }}>{active.configured ? <>Using {active.source === "db" ? "the SMTP details saved here" : "the EMAIL_* values from the server's .env file"} · sender <code>{active.user}</code></> : "Add SMTP details below, or set EMAIL_USER and EMAIL_PASS on the server."}</div>
          {s.lastTest?.at && <div className="faint" style={{ fontSize: 12, marginTop: 3 }}>Last test {timeAgo(s.lastTest.at)} by {s.lastTest.by || "an admin"}: {s.lastTest.ok ? "delivered" : `failed — ${s.lastTest.message}`}</div>}
        </div>
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: 6 }}>
          <Switch checked={f.useCustomSmtp} onChange={(v) => set({ useCustomSmtp: v })} label="Use custom SMTP" />
          <div><div style={{ fontWeight: 600 }}>Use my own SMTP server</div><div className="faint" style={{ fontSize: 12.5 }}>Off = keep using the server's .env settings{load.data.envConfigured ? "" : " (none found)"}. The password is stored encrypted and is never shown again.</div></div>
        </div>

        {f.useCustomSmtp && (
          <div style={{ marginTop: 14, display: "grid", gap: 12 }}>
            <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
              <span className="faint" style={{ fontSize: 12.5 }}>Quick fill:</span>
              {PRESETS.map((p) => <button key={p.name} className="btn btn-outline btn-sm" onClick={() => set({ host: p.host, port: p.port, secure: p.secure })}>{p.name}</button>)}
            </div>
            {(() => { const m = PRESETS.find((p) => p.host === f.host); return m ? <div className="muted" style={{ fontSize: 12.5 }}><Icon name="info" size={13} /> {m.note}</div> : null; })()}
            <div className="grid" style={{ gridTemplateColumns: "2fr 1fr", gap: 12 }}>
              <Field label="SMTP host" hint={errors.host}><input className="input" value={f.host} placeholder="smtp.example.com" onChange={(e) => set({ host: e.target.value })} /></Field>
              <Field label="Port" hint={errors.port}><input className="input" type="number" value={f.port} onChange={(e) => set({ port: e.target.value })} /></Field>
            </div>
            <div className="row"><Switch checked={f.secure} onChange={(v) => set({ secure: v })} label="Secure SSL" /><div><div>Secure connection (SSL/TLS)</div><div className="faint" style={{ fontSize: 12.5 }}>Turn on for port 465. Leave off for 587 (STARTTLS is used automatically).</div></div></div>
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Field label="Username" hint={errors.username}><input className="input" autoComplete="off" value={f.username} onChange={(e) => set({ username: e.target.value })} /></Field>
              <Field label="Password" hint={errors.password || (hasPw ? "A password is saved. Leave blank to keep it." : "")}>
                <div style={{ position: "relative" }}>
                  <input className="input" type={show ? "text" : "password"} autoComplete="new-password" value={f.password} placeholder={hasPw ? "••••••••  (saved)" : ""} onChange={(e) => set({ password: e.target.value })} style={{ paddingRight: 40 }} />
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" style={{ position: "absolute", right: 4, top: 4 }} onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"}><Icon name={show ? "eyeoff" : "eye"} size={15} /></button>
                </div>
              </Field>
              <Field label="From name" hint="Shown as the sender name"><input className="input" value={f.fromName} placeholder="Blood Donation" onChange={(e) => set({ fromName: e.target.value })} /></Field>
              <Field label="From address" hint={errors.fromEmail || "Leave blank to use the username"}><input className="input" value={f.fromEmail} placeholder="no-reply@yourdomain.com" onChange={(e) => set({ fromEmail: e.target.value })} /></Field>
              <Field label="Reply-To (optional)" hint={errors.replyTo || "Where customer replies go"}><input className="input" value={f.replyTo} placeholder="support@yourdomain.com" onChange={(e) => set({ replyTo: e.target.value })} /></Field>
            </div>
            <div className="row"><Switch checked={f.tlsStrict} onChange={(v) => set({ tlsStrict: v })} label="Strict TLS" /><div><div>Reject invalid certificates</div><div className="faint" style={{ fontSize: 12.5 }}>Recommended for public providers like Gmail. Leave off if your host uses a self-signed certificate.</div></div></div>
          </div>
        )}

        <div style={{ borderTop: "1px solid var(--border)", marginTop: 16, paddingTop: 14 }} className="row">
          <Switch checked={f.customerEmailsEnabled} onChange={(v) => set({ customerEmailsEnabled: v })} label="Customer emails" />
          <div><div style={{ fontWeight: 600 }}>Send activity emails to customers</div><div className="faint" style={{ fontSize: 12.5 }}>Request updates, donation reminders, support replies, review results. Verification codes and security alerts are always sent.</div></div>
        </div>
      </div>

      <div className="card">
        <h2 className="card-title" style={{ marginBottom: 10 }}>Test it</h2>
        <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
          <button className="btn btn-outline" disabled={!!busy} onClick={test}><Icon name="zap" size={15} />{busy === "conn" ? "Connecting…" : "Test connection"}</button>
          <div className="spacer" />
          <input className="input" style={{ width: 260 }} value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="Send a test email to…" aria-label="Test recipient" />
          <button className="btn btn-outline" disabled={!!busy || !testTo} onClick={sendTest}><Icon name="send" size={15} />{busy === "send" ? "Sending…" : "Send test email"}</button>
        </div>
        <div className="faint" style={{ fontSize: 12, marginTop: 8 }}>Tests use the values currently in the form (even if unsaved){f.useCustomSmtp ? "" : " — or the server's .env settings when custom SMTP is off"}.</div>
        {result && <div role="status" style={{ marginTop: 12, padding: "10px 14px", borderRadius: 10, background: result.ok ? "color-mix(in srgb, var(--success) 12%, transparent)" : "var(--crimson-soft)", color: result.ok ? "var(--success)" : "var(--crimson)", fontSize: 13.5, fontWeight: 500 }}><Icon name={result.ok ? "check" : "alert"} size={15} /> {result.msg}</div>}
      </div>

      <div className="row" style={{ position: "sticky", bottom: 0, padding: "12px 0", background: "linear-gradient(transparent, var(--bg) 40%)" }}>
        <div className="spacer" /><button className="btn btn-primary" disabled={busy === "save"} onClick={save}>{busy === "save" ? "Saving…" : "Save email settings"}</button>
      </div>
    </div>
  );
}

/* ============================== Templates ============================== */
type Draft = { subject: string; bodyHtml: string; enabled: boolean };
const STARTER = `<h2>Hello {name},</h2>\n<p>Write your message here.</p>\n<p><a href="{appUrl}">Open {appName}</a></p>`;

function TemplatesTab() {
  const list = useLoad<any[]>(() => adminApi.listEmailTemplates().then((r) => r.data.templates), []);
  const [sel, setSel] = useState("");
  useEffect(() => { if (!sel && list.data?.length) setSel(list.data[0].key); }, [list.data, sel]);
  const groups = useMemo(() => {
    const m = new Map<string, any[]>();
    (list.data || []).forEach((t) => { if (!m.has(t.group)) m.set(t.group, []); m.get(t.group)!.push(t); });
    return [...m.entries()];
  }, [list.data]);

  if (list.loading && !list.data) return <div className="card"><SkeletonRows rows={8} cols={2} /></div>;
  if (!list.data) return <div className="card"><Empty icon="alert" title="Couldn't load templates" hint={list.error} /></div>;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: 16, alignItems: "start" }} className="tpl-grid">
      <div className="card card-flush" style={{ maxHeight: "calc(100vh - 220px)", overflowY: "auto" }}>
        {groups.map(([g, ts]) => (
          <div key={g}>
            <div className="faint" style={{ padding: "12px 16px 4px", fontSize: 11.5, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase" }}>{g}</div>
            {ts.map((t) => {
              const custom = Object.values(t.overrides || {}).some((o: any) => o?.enabled);
              return (
                <button key={t.key} onClick={() => setSel(t.key)} className="row" style={{ width: "100%", textAlign: "left", padding: "9px 16px", gap: 8, background: sel === t.key ? "var(--surface-hover)" : "transparent", border: "none", borderLeft: `3px solid ${sel === t.key ? "var(--crimson)" : "transparent"}`, cursor: "pointer", color: "inherit" }}>
                  <span style={{ flex: 1, fontSize: 13.5, fontWeight: sel === t.key ? 600 : 500 }}>{t.label}</span>
                  {t.audience === "staff" && <span className="badge badge-muted">staff</span>}
                  {custom && <span className="badge badge-indigo">edited</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {sel ? <TemplateEditor key={sel} templateKey={sel} onSaved={list.reload} /> : <div className="card"><Empty icon="file" title="Pick a template" /></div>}
    </div>
  );
}

function TemplateEditor({ templateKey, onSaved }: { templateKey: string; onSaved: () => void }) {
  const toast = useToast();
  const { confirm } = useConfirm();
  const { admin } = useAdminAuth();
  const load = useLoad<any>(() => adminApi.getEmailTemplate(templateKey).then((r) => r.data), [templateKey]);
  const [lang, setLang] = useState<"en" | "ur">("en");
  const [drafts, setDrafts] = useState<Record<"en" | "ur", Draft>>({ en: { subject: "", bodyHtml: "", enabled: true }, ur: { subject: "", bodyHtml: "", enabled: true } });
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [busy, setBusy] = useState("");
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [testTo, setTestTo] = useState("");
  useEffect(() => { if (admin?.email) setTestTo(admin.email); }, [admin]);

  useEffect(() => {
    if (!load.data) return;
    const o = load.data.overrides;
    const mk = (x: any): Draft => ({ subject: x?.subject || "", bodyHtml: x?.bodyHtml || "", enabled: x ? x.enabled !== false : true });
    setDrafts({ en: mk(o.en), ur: mk(o.ur) });
  }, [load.data]);

  const d = drafts[lang];
  const dSubject = useDebounced(d.subject, 450);
  const dBody = useDebounced(d.bodyHtml, 450);
  useEffect(() => {
    let off = false;
    adminApi.previewEmailTemplate(templateKey, { lang, subject: dSubject, bodyHtml: dBody }).then((r) => { if (!off) setPreview({ subject: r.data.subject, html: r.data.html }); }).catch(() => {});
    return () => { off = true; };
  }, [templateKey, lang, dSubject, dBody]);

  if (load.loading && !load.data) return <div className="card"><SkeletonRows rows={6} cols={2} /></div>;
  if (!load.data) return <div className="card"><Empty icon="alert" title="Couldn't load this template" hint={load.error} /></div>;
  const t = load.data.template;
  const saved = load.data.overrides[lang];
  const patch = (p: Partial<Draft>) => setDrafts((prev) => ({ ...prev, [lang]: { ...prev[lang], ...p } }));
  const insert = (name: string) => {
    const token = `{${name}}`;
    const el = bodyRef.current;
    if (!el || t.lockedBody) { patch({ subject: d.subject + token }); return; }
    const a = el.selectionStart ?? d.bodyHtml.length, b = el.selectionEnd ?? a;
    patch({ bodyHtml: d.bodyHtml.slice(0, a) + token + d.bodyHtml.slice(b) });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + token.length, a + token.length); });
  };

  const save = async () => {
    setBusy("save");
    try {
      const r = await adminApi.saveEmailTemplate(templateKey, { lang, subject: d.subject, bodyHtml: d.bodyHtml, enabled: d.enabled });
      toast.success("Template saved"); (r.data.warnings || []).forEach((w: string) => toast.info(w)); load.reload(); onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(""); }
  };
  const reset = async () => {
    if (!(await confirm({ title: "Reset to the default?", message: `Your ${lang === "en" ? "English" : "Urdu"} edits to “${t.label}” will be removed and the built-in email is used again.`, confirmLabel: "Reset", danger: true }))) return;
    setBusy("reset");
    try { await adminApi.resetEmailTemplate(templateKey, lang); toast.success("Back to the default"); setDrafts((p) => ({ ...p, [lang]: { subject: "", bodyHtml: "", enabled: true } })); load.reload(); onSaved(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(""); }
  };
  const sendTest = async () => {
    setBusy("test");
    try { const r = await adminApi.sendEmailTemplateTest(templateKey, { lang, to: testTo, subject: d.subject, bodyHtml: d.bodyHtml }); (r.data.success ? toast.success : toast.error)(r.data.message); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(""); }
  };
  const dirty = (saved?.subject || "") !== d.subject || (saved?.bodyHtml || "") !== d.bodyHtml || (saved ? saved.enabled !== false : true) !== d.enabled;

  return (
    <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
      <div className="card">
        <div className="row" style={{ alignItems: "flex-start", gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 className="card-title" style={{ marginBottom: 2 }}>{t.label}</h2>
            <div className="muted" style={{ fontSize: 13 }}>{t.description}</div>
          </div>
          <Segmented<"en" | "ur"> value={lang} onChange={setLang} items={[{ key: "en", label: "English" }, { key: "ur", label: "اردو" }]} />
        </div>

        {t.lockedBody && <div className="row" style={{ marginTop: 12, padding: "10px 12px", borderRadius: 10, background: "var(--surface-alt)", fontSize: 13, gap: 8 }}><Icon name="lock" size={15} />This is a security email. Only the subject can be changed so verification codes and safety warnings can't be broken.</div>}

        <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
          <Field label="Subject" hint={`Default: ${load.data.defaults[lang].subject}`}>
            <input className="input" dir={lang === "ur" ? "rtl" : "ltr"} value={d.subject} maxLength={200} placeholder="Leave empty to use the default subject" onChange={(e) => patch({ subject: e.target.value })} />
          </Field>
          {!t.lockedBody && (
            <Field label="Message body (HTML)" hint="Leave empty to keep the built-in design. Your text is placed inside the branded email layout.">
              <textarea ref={bodyRef} className="textarea" dir={lang === "ur" ? "rtl" : "ltr"} rows={9} spellCheck={false} style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12.5 }} value={d.bodyHtml} placeholder="e.g. <p>Hello {name}, …</p>" onChange={(e) => patch({ bodyHtml: e.target.value })} />
            </Field>
          )}
          <div>
            <div className="faint" style={{ fontSize: 12, marginBottom: 6 }}>Click to insert a placeholder (filled in automatically for each customer):</div>
            <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
              {t.vars.map((v: any) => <button key={v.name} className="btn btn-outline btn-sm" title={v.hint} onClick={() => insert(v.name)}><code>{`{${v.name}}`}</code></button>)}
              {!t.lockedBody && !d.bodyHtml && <button className="btn btn-ghost btn-sm" onClick={() => patch({ bodyHtml: STARTER })}><Icon name="plus" size={14} />Start from a simple layout</button>}
            </div>
          </div>
          <div className="row"><Switch checked={d.enabled} onChange={(v) => patch({ enabled: v })} label="Use my edits" /><span>Use my edits <span className="faint">(turn off to temporarily go back to the default without deleting them)</span></span></div>
        </div>

        <div className="row" style={{ marginTop: 16, flexWrap: "wrap", gap: 8 }}>
          <button className="btn btn-primary" disabled={!dirty || busy === "save" || (!d.subject.trim() && !d.bodyHtml.trim())} onClick={save}>{busy === "save" ? "Saving…" : "Save template"}</button>
          {saved && <button className="btn btn-outline" disabled={!!busy} onClick={reset}><Icon name="history" size={15} />Reset to default</button>}
          <div className="spacer" />
          <input className="input" style={{ width: 230 }} value={testTo} onChange={(e) => setTestTo(e.target.value)} aria-label="Test recipient" placeholder="Send a test to…" />
          <button className="btn btn-outline" disabled={!!busy || !testTo} onClick={sendTest}><Icon name="send" size={15} />{busy === "test" ? "Sending…" : "Send test"}</button>
        </div>
        {saved?.updatedBy && <div className="faint" style={{ fontSize: 12, marginTop: 8 }}>Last edited by {saved.updatedBy} · {fmtDate(saved.updatedAt, true)}</div>}
      </div>

      <div className="card card-flush">
        <div className="row" style={{ padding: "12px 16px", borderBottom: "1px solid var(--border)" }}>
          <strong style={{ fontSize: 13.5 }}>Live preview</strong><span className="faint" style={{ fontSize: 12 }}>with sample data</span><div className="spacer" />
          {preview && <span className="muted truncate" style={{ fontSize: 12.5, maxWidth: "60%" }}>Subject: {preview.subject}</span>}
        </div>
        {preview ? <iframe title="Email preview" sandbox="" srcDoc={preview.html} style={{ width: "100%", height: 560, border: 0, background: "#fff", display: "block" }} /> : <div style={{ padding: 20 }}><SkeletonRows rows={4} cols={1} /></div>}
      </div>
    </div>
  );
}

/* ============================ Staff alerts ============================ */
const CATS: [string, string][] = [["verification", "Organisation verification"], ["support", "Support chats"], ["requests", "Blood requests"], ["reviews", "Reviews"], ["community", "Community & heroes"], ["safety", "Chat safety flags"], ["security", "Security & privacy"], ["users", "Users"], ["calls", "Support calls"], ["system", "System"]];

function AlertsTab() {
  const toast = useToast();
  const load = useLoad<any>(() => adminApi.getEmailSettings().then((r) => r.data), []);
  const [a, setA] = useState<any>(null);
  const [extra, setExtra] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (load.data) { const x = load.data.settings.adminAlerts; setA({ enabled: !!x.enabled, categories: x.categories || [], minIntervalMinutes: x.minIntervalMinutes ?? 5 }); setExtra((x.extraRecipients || []).join("\n")); } }, [load.data]);
  if (!a) return <div className="card">{load.error ? <Empty icon="alert" title="Couldn't load settings" hint={load.error} /> : <SkeletonRows rows={5} cols={2} />}</div>;
  const toggleCat = (k: string) => setA((p: any) => ({ ...p, categories: p.categories.includes(k) ? p.categories.filter((c: string) => c !== k) : [...p.categories, k] }));
  const save = async () => {
    setSaving(true);
    try {
      const extraRecipients = extra.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
      await adminApi.updateEmailSettings({ adminAlerts: { ...a, minIntervalMinutes: Number(a.minIntervalMinutes), extraRecipients } });
      toast.success("Staff alert settings saved"); load.reload();
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };
  return (
    <div style={{ display: "grid", gap: 16, maxWidth: 860 }}>
      <div className="card">
        <div className="row"><Switch checked={a.enabled} onChange={(v) => setA({ ...a, enabled: v })} label="Staff alert emails" /><div><div style={{ fontWeight: 600 }}>Email staff when something needs attention</div><div className="faint" style={{ fontSize: 12.5 }}>Sent to every team member whose role can see that category, plus any extra addresses below. Each person can also opt in or out for themselves under Notifications › Preferences.</div></div></div>
        <div style={{ marginTop: 16, opacity: a.enabled ? 1 : 0.55 }}>
          <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 8 }}>Send an email for</div>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 8 }}>
            {CATS.map(([k, label]) => (
              <label key={k} className="row" style={{ gap: 8, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 10, cursor: "pointer" }}>
                <input type="checkbox" checked={a.categories.includes(k)} disabled={!a.enabled} onChange={() => toggleCat(k)} /><span style={{ fontSize: 13.5 }}>{label}</span>
              </label>
            ))}
          </div>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 16 }}>
            <Field label="Extra recipients" hint="One address per line (up to 10). They receive every selected category."><textarea className="textarea" rows={3} disabled={!a.enabled} value={extra} placeholder="ops@yourdomain.com" onChange={(e) => setExtra(e.target.value)} /></Field>
            <Field label="Minimum minutes between emails" hint="Per person and type of alert — prevents floods. 0 = send every one."><input className="input" type="number" min={0} max={1440} disabled={!a.enabled} value={a.minIntervalMinutes} onChange={(e) => setA({ ...a, minIntervalMinutes: e.target.value })} /></Field>
          </div>
        </div>
      </div>
      {!load.data.active.configured && a.enabled && <div className="card" style={{ background: "var(--crimson-soft)", color: "var(--crimson)" }}><Icon name="alert" size={15} /> Email isn't configured yet, so these alerts can't be delivered. Set up SMTP first.</div>}
      <div className="row"><div className="spacer" /><button className="btn btn-primary" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save alert settings"}</button></div>
    </div>
  );
}

/* ============================ Delivery log ============================ */
function LogTab() {
  const [status, setStatus] = useState<"all" | "sent" | "failed">("all");
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 350);
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [status, dq]);
  const load = useLoad<any>(() => adminApi.getEmailLog({ status: status === "all" ? undefined : status, q: dq || undefined, page, limit: 25 }).then((r) => r.data), [status, dq, page]);
  return (
    <div>
      <div className="toolbar">
        <Segmented<"all" | "sent" | "failed"> value={status} onChange={setStatus} items={[{ key: "all", label: "All" }, { key: "sent", label: "Delivered" }, { key: "failed", label: "Failed" }]} />
        <SearchInput value={q} onChange={setQ} placeholder="Search recipient, subject or template" />
        <div className="spacer" />
        {load.data && <span className="muted" style={{ fontSize: 13 }}>Last 24 h: <strong style={{ color: "var(--success)" }}>{load.data.stats.sent24}</strong> delivered · <strong style={{ color: load.data.stats.failed24 ? "var(--crimson)" : undefined }}>{load.data.stats.failed24}</strong> failed</span>}
        <ExportButton<any> filename="email-log" disabled={!load.data || load.data.pagination.total === 0}
          columns={[{ header: "When", get: (l) => l.createdAt }, { header: "To", get: (l) => l.to }, { header: "Subject", get: (l) => l.subject }, { header: "Template", get: (l) => l.template }, { header: "Result", get: (l) => l.status }, { header: "Error", get: (l) => l.error }]}
          fetchPage={(p) => adminApi.getEmailLog({ status: status === "all" ? undefined : status, q: dq || undefined, page: p, limit: 100 }).then((r) => ({ rows: r.data.logs, totalPages: r.data.pagination.totalPages }))} />
        <button className="btn btn-outline" onClick={load.reload}><Icon name="refresh" size={15} />Refresh</button>
      </div>
      <div className="card card-flush">
        {load.loading && !load.data ? <SkeletonRows rows={8} cols={5} /> : load.error ? <Empty icon="alert" title="Couldn't load the log" hint={load.error} />
          : !load.data || load.data.logs.length === 0 ? <Empty icon="mail" title="No emails logged yet" hint="Every email sent from now on appears here for 60 days (recipient, subject and result only — never the message text)." />
          : (
            <>
              <div className="table-wrap"><table>
                <thead><tr><th>When</th><th>To</th><th>Subject</th><th>Template</th><th>Result</th></tr></thead>
                <tbody>{load.data.logs.map((l: any) => (
                  <tr key={l._id}>
                    <td className="faint" style={{ whiteSpace: "nowrap" }} title={fmtDate(l.createdAt, true)}>{timeAgo(l.createdAt)}</td>
                    <td>{l.to}</td>
                    <td style={{ maxWidth: 320 }} className="truncate">{l.subject}</td>
                    <td><code>{l.template || "—"}</code></td>
                    <td>{l.status === "sent" ? <span className="badge badge-teal">Delivered</span> : <span className="badge badge-coral" title={l.error}>Failed</span>}{l.status === "failed" && l.error && <div className="faint" style={{ fontSize: 11.5, maxWidth: 260 }}>{l.error}</div>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              <Pager page={page} totalPages={load.data.pagination.totalPages} total={load.data.pagination.total} onPage={setPage} />
            </>
          )}
      </div>
    </div>
  );
}
