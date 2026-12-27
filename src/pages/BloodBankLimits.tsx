import React, { useState } from "react";
import { adminApi } from "../api/admin";
import { Empty, SkeletonRows, useLoad } from "../ui/kit";
import { useConfirm, useToast } from "../ui/overlays";
import { errMsg } from "../ui/format";

// The platform's time limits for blood banks (Settings page). A bank chooses its own times
// inside the range; the rows without a range apply to every bank.
type Limit = { key: string; label: string; platformOnly: boolean; value: number; min: number; max: number };
type Part = "value" | "min" | "max";
const HINT: Record<string, string> = {
  urgentAlertMinutes: "When nobody at the bank has answered by then.",
  urgentCloseMinutes: "So the person can look elsewhere.",
  plannedCloseMinutes: "For blood needed on a later date.",
  holdMinutes: "Suggested when staff hold blood.",
  maxHoldMinutes: "Counted from when the blood was first held.",
  graceMinutes: "Before uncollected blood goes back to stock.",
  contactDays: "Then the name, phone number and hospital are erased. A request keeps the days it was sent with.",
  identityDays: "Then the pictures are erased for good. A shorter time also applies to pictures already stored.",
};
const PART: Record<Part, string> = { value: "Default", min: "Shortest", max: "Longest" };
const inWords = (minutes: number) => (minutes >= 60 ? `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}` : "");

export default function BloodBankLimits() {
  const toast = useToast();
  const { confirm } = useConfirm();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const load = useLoad<{ settings: Limit[] }>(() => adminApi.bloodBankLimits().then((r) => r.data), []);
  const rows = load.data?.settings || [];

  const text = (l: Limit, part: Part) => draft[`${l.key}.${part}`] ?? String(l[part]);
  const changed = rows.filter((l) => (["value", "min", "max"] as Part[]).some((p) => text(l, p) !== String(l[p])));

  const save = async () => {
    const settings: Record<string, Partial<Record<Part, number>>> = {};
    const wrong: Record<string, string> = {};
    for (const l of changed) {
      settings[l.key] = {};
      for (const p of ["value", "min", "max"] as Part[]) {
        const s = text(l, p).trim();
        if (s === String(l[p])) continue;
        if (!/^\d+$/.test(s)) wrong[l.key] = "Enter whole numbers.";
        else settings[l.key][p] = Number(s);
      }
    }
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    const pictures = rows.find((l) => l.key === "identityDays");
    const days = settings.identityDays?.value;
    if (pictures && days !== undefined && days < pictures.value && !(await confirm({
      title: "Erase identity pictures sooner?",
      message: `Pictures of identity cards older than ${days} day${days === 1 ? "" : "s"} after a decision are erased at the next daily clean-up. They can't be brought back.`,
      confirmLabel: "Save and erase sooner",
      danger: true,
    }))) return;
    setSaving(true);
    try {
      await adminApi.updateBloodBankLimits(settings);
      setDraft({});
      load.reload();
      toast.success("Saved");
    } catch (e: any) {
      setErrors(e?.response?.data?.errors || {});
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const input = (l: Limit, part: Part) => (
    <div>
      <input className="input" inputMode="numeric" style={{ width: 84 }} aria-label={`${l.label}: ${PART[part]}`} value={text(l, part)} disabled={saving}
        onChange={(e) => { setErrors({}); setDraft((d) => ({ ...d, [`${l.key}.${part}`]: e.target.value })); }} />
      {l.key.endsWith("Minutes") && <div className="faint" style={{ fontSize: 11.5, minHeight: 16 }}>{inWords(Number(text(l, part)))}</div>}
    </div>
  );
  const name = (l: Limit) => (
    <>
      <b>{l.label}</b>
      <div className="faint" style={{ fontSize: 12.5, whiteSpace: "normal" }}>{HINT[l.key]}</div>
      {errors[l.key] && <div role="alert" style={{ fontSize: 12.5, color: "var(--crimson)" }}>{errors[l.key]}</div>}
    </>
  );

  if (load.loading && !load.data) return <div style={{ padding: 16 }}><SkeletonRows rows={6} cols={4} /></div>;
  if (load.error) return <Empty icon="alert" title="Couldn't load the limits" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} />;
  return (
    <>
      <div className="table-wrap">
        <table>
          <thead><tr><th>In minutes</th><th>Default</th><th>Shortest</th><th>Longest</th></tr></thead>
          <tbody>
            {rows.filter((l) => !l.platformOnly).map((l) => (
              <tr key={l.key}><td>{name(l)}</td><td>{input(l, "value")}</td><td>{input(l, "min")}</td><td>{input(l, "max")}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.filter((l) => l.platformOnly).map((l) => (
        <div className="opt" key={l.key}><div className="t">{name(l)}</div><div className="ctl">{input(l, "value")}<span className="faint" style={{ fontSize: 12.5 }}>{l.min} to {l.max}</span></div></div>
      ))}
      <div className="opt">
        <div className="t"><span>Changes apply to new requests. These start values are for testing: blood banks, a transfusion doctor and a lawyer still have to confirm them before launch.</span></div>
        <div className="ctl">
          {changed.length > 0 && <button className="btn btn-outline" disabled={saving} onClick={() => { setDraft({}); setErrors({}); }}>Undo</button>}
          <button className="btn btn-primary" disabled={saving || !changed.length} onClick={save}>{saving ? "Saving…" : "Save limits"}</button>
        </div>
      </div>
    </>
  );
}
