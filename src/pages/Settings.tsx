import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PageLoading from "../ui/PageLoading";
import { adminApi } from "../api/admin";
import { Field, PageHeader, Switch } from "../ui/kit";
import { useToast } from "../ui/overlays";
import Icon from "../ui/Icon";
import { errMsg } from "../ui/format";
import BloodBankLimits from "./BloodBankLimits";

type SettingsData = {
  defaultLanguage: string; criticalRequestAlertMinutes: number; donorDataRetentionYears: number;
  require2FAForAdmins: boolean; restrictAdminIpAllowlist: boolean; autoLockAdminSessionMinutes: number;
};
type NumKey = "criticalRequestAlertMinutes" | "donorDataRetentionYears" | "autoLockAdminSessionMinutes";

function Section({ icon, title, desc, children }: { icon: string; title: string; desc: string; children: React.ReactNode }) {
  return (
    <section className="card sect">
      <div className="sect-head"><span className="ico"><Icon name={icon} size={18} /></span><div><h2>{title}</h2><p>{desc}</p></div></div>
      {children}
    </section>
  );
}

export default function Settings() {
  const toast = useToast();
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [draft, setDraft] = useState<Partial<Record<NumKey, string>>>({});
  const [saving, setSaving] = useState("");

  useEffect(() => { adminApi.getSettings().then((res) => setSettings(res.data.settings)).catch((e) => toast.error(errMsg(e))); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (patch: Partial<SettingsData>, key: string) => {
    setSaving(key);
    try {
      const res = await adminApi.updateSettings(patch);
      setSettings(res.data.settings);
      toast.success("Saved");
    } catch (e) { toast.error(errMsg(e)); } finally { setSaving(""); }
  };
  const saveNum = (key: NumKey, min: number, max: number) => {
    const raw = draft[key];
    if (raw === undefined || !settings) return;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < min || n > max) { toast.error(`Enter a number from ${min} to ${max}.`); setDraft((d) => { const c = { ...d }; delete c[key]; return c; }); return; }
    setDraft((d) => { const c = { ...d }; delete c[key]; return c; });
    if (n !== settings[key]) save({ [key]: n } as Partial<SettingsData>, key);
  };
  const numField = (key: NumKey, min: number, max: number, unit: string) => (
    <div className="ctl">
      <input className="input" type="number" min={min} max={max} style={{ width: 96 }} aria-label={key}
        value={draft[key] ?? String(settings ? settings[key] : "")} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
        onBlur={() => saveNum(key, min, max)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} disabled={saving === key} />
      <span className="faint" style={{ fontSize: 12.5 }}>{unit}</span>
    </div>
  );

  if (!settings) return <PageLoading />;

  return (
    <div style={{ maxWidth: 940 }}>
      <PageHeader title="Settings" subtitle="Platform-wide rules. Changes save automatically and take effect straight away, except the blood bank limits, which you save together." />

      <div className="grid" style={{ gap: 18 }}>
        <Section icon="globe" title="General" desc="Language and defaults for new users.">
          <div className="opt"><div className="t"><b>Default language</b><span>Used for new users until they choose their own. Urdu is fully supported across the app.</span></div>
            <div className="ctl"><select className="select" style={{ width: 160 }} value={settings.defaultLanguage} disabled={saving === "lang"} onChange={(e) => save({ defaultLanguage: e.target.value }, "lang")}><option value="en">English</option><option value="ur">اردو (Urdu)</option></select></div></div>
        </Section>

        <Section icon="bell" title="Alerts & data" desc="When staff are warned, and how long records are kept.">
          <div className="opt"><div className="t"><b>Critical request alert</b><span>Raise a staff alert when a critical blood request is still unmatched after this long.</span></div>{numField("criticalRequestAlertMinutes", 1, 1440, "minutes")}</div>
          <div className="opt"><div className="t"><b>Donor data retention</b><span>Donor records are kept for this many years after the donor's last activity.</span></div>{numField("donorDataRetentionYears", 1, 50, "years")}</div>
        </Section>

        <Section icon="drop" title="Blood banks" desc="How long requests wait and blood is held. A bank chooses its own times between the shortest and the longest.">
          <BloodBankLimits />
        </Section>

        <Section icon="lock" title="Security" desc="Protect the admin console.">
          <div className="opt"><div className="t"><b>Auto-lock idle admin sessions</b><span>An admin who is idle longer than this is signed out on their next action. Set 0 to turn it off.</span></div>{numField("autoLockAdminSessionMinutes", 0, 1440, "minutes")}</div>
          <div className="opt"><div className="t"><b>Restrict admin sign-in to the IP allow-list</b><span>Only enforced once at least one range exists. Manage ranges in the <Link to="/security" style={{ color: "var(--crimson)", fontWeight: 600 }}>Security center</Link>.</span></div>
            <div className="ctl"><Switch checked={settings.restrictAdminIpAllowlist} disabled={saving === "ip"} onChange={(v) => save({ restrictAdminIpAllowlist: v }, "ip")} label="Restrict to IP allow-list" /></div></div>
          <div className="opt"><div className="t"><b>Require 2-step verification for admins</b><span>The preference is saved, but no 2-step challenge is wired into sign-in yet, so it does not change login today.</span></div>
            <div className="ctl"><span className="badge badge-amber" style={{ textTransform: "none" }}>Not enforced yet</span><Switch checked={settings.require2FAForAdmins} disabled={saving === "2fa"} onChange={(v) => save({ require2FAForAdmins: v }, "2fa")} label="Require 2-step verification" /></div></div>
        </Section>

        <section className="card" style={{ background: "color-mix(in srgb, var(--indigo) 6%, var(--surface))" }}>
          <h2 className="card-title" style={{ marginBottom: 10 }}>Looking for something else?</h2>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
            {[
              { to: "/app-control", icon: "toggle", t: "App control", s: "Feature switches, maintenance, community" },
              { to: "/email", icon: "mail", t: "Email center", s: "SMTP, templates, delivery log" },
              { to: "/notifications?tab=prefs", icon: "bell", t: "Notification preferences", s: "Sound, desktop, email alerts" },
              { to: "/security", icon: "shieldcheck", t: "Security center", s: "Sessions, IP allow-list, audit" },
            ].map((l) => (
              <Link key={l.to} to={l.to} className="qa"><span className="ico"><Icon name={l.icon} size={18} /></span><span><b>{l.t}</b><span className="s">{l.s}</span></span></Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
