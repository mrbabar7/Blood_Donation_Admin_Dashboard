import React, { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import PageLoading from "../ui/PageLoading";
import Icon from "../ui/Icon";
import { Empty, Field, useLoad } from "../ui/kit";
import { useConfirm, useToast } from "../ui/overlays";
import { errMsg } from "../ui/format";
import { pktDeadline, V2StatusBadge, type V2Row } from "../components/LifecycleRequestsPanel";
import { REASONS } from "./LifecycleCases";

// One Needs Attention case (FD 12, 13): the parties' accounts, Admin contact log,
// evidence (opened through logged, short-lived links), the outcome with its basis
// rules, appeals decided by a different Admin, restrictions and legal hold.
type Party = "seeker" | "donor";
type Named = { id: string; name: string } | null;
type Statement = { role: Party; kind: "happened" | "not_happened"; via: string; details: string; at: string };
type Evidence = { id: string; byRole: string; stage: string; tier: "strong" | "supporting" | null; note: string; mimeType: string; bytes: number; at: string; deleted: boolean };
type Detail = {
  case: {
    id: string; cardId: string; reason: string; status: string; openedAt: string; assignedAdmin: Named; legalHold: boolean;
    outcome: { status: string; name: string; basis: string; note: string; verifiedDonationDate: string | null; decidedBy: Named; decidedAt: string } | null;
    contacts: { id: string; admin: Named; at: string; party: Party; method: string; result: string; note: string }[];
    appeals: { id: string; role: Party; at: string; reason: string; status: string; decidedBy: Named; decidedAt: string | null; newOutcome: string | null; note: string }[];
    closedAt: string | null; retainUntil: string | null; request: V2Row | null;
  };
  positions: Record<Party, "happened" | "not_happened" | null>;
  failure: (Statement & { reportedBy: Party; response: Statement | null }) | null;
  statements: Statement[];
  silent: Party[];
  appealDeadline: string | null;
  capacity: "assigned" | "appeal" | "supervisor" | null;
  canDecide: boolean;
  me: { id: string; supervisor: boolean };
  evidence: Evidence[];
  evidenceAccess: { evidenceId: string; admin: Named; capacity: string; action: string; at: string }[];
  restrictions: { id: string; role: Party; from: string; until: string; liftedAt: string | null; createdBy: Named; appeal: { status: string } | null }[];
  presumedRest: { until: string } | null;
  outcomes: { status: string; name: string; bases: string[] }[];
};

const BASIS_LABEL: Record<string, string> = {
  both_confirmed: "Both parties confirm",
  reliable_evidence: "Reliable evidence (Strong or Supporting)",
  strong_evidence: "Strong evidence (facility record)",
  unverified: "Could not be verified",
};
const KIND = { happened: "Donation happened", not_happened: "Donation didn't happen" };
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString() : "—");
const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default function LifecycleCaseDetail() {
  const { id } = useParams();
  const toast = useToast();
  const { confirm } = useConfirm();
  const detail = useLoad<Detail>(() => adminApi.getCase(String(id)).then((r) => r.data), [id]);
  useLiveRefresh("requests", detail.reload);
  const [busy, setBusy] = useState(false);
  const run = async (p: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await p(); toast.success(ok); detail.reload(); return true; } catch (e) { toast.error(errMsg(e)); return false; } finally { setBusy(false); }
  };

  if (detail.loading && !detail.data) return <PageLoading />;
  if (detail.error || !detail.data) return <Empty icon="alert" title="Couldn't load this case" hint={detail.error} action={<button className="btn btn-outline" onClick={detail.reload}>Try again</button>} />;
  const d = detail.data;
  const c = d.case;
  const r = c.request;
  const mineOrSupervisor = d.capacity === "assigned" || d.capacity === "supervisor";
  const canWork = c.status === "open" && mineOrSupervisor;

  return (
    <div>
      <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 4 }}>
        <Link to="/cases" style={{ color: "var(--text-secondary)" }}>People · Request cases</Link>
      </div>
      <h1 style={{ marginTop: 0, marginBottom: 6 }}>Case #{c.id.slice(-6).toUpperCase()}</h1>
      <div className="muted" style={{ marginBottom: 18 }}>{REASONS[c.reason] || c.reason} · opened {when(c.openedAt)}</div>

      <div className="card" style={{ marginBottom: 16, display: "flex", gap: 24, flexWrap: "wrap", alignItems: "center" }}>
        {r && <div><V2StatusBadge row={r} />{r.label ? <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>{r.label.name}</div> : null}</div>}
        {r && <div><div className="muted" style={{ fontSize: 12 }}>Seeker</div><div style={{ fontWeight: 600 }}>{r.seeker.name || "—"}{r.city ? ` · ${r.city}` : ""}</div></div>}
        {r && <div><div className="muted" style={{ fontSize: 12 }}>Donor</div><div style={{ fontWeight: 600 }}>{r.donor.name || "—"}</div></div>}
        {r && <div><div className="muted" style={{ fontSize: 12 }}>Blood group</div><span className="blood">{r.bloodGroup}</span></div>}
        {r && r.deadline && <div><div className="muted" style={{ fontSize: 12 }}>Deadline</div><div className="num">{pktDeadline(r)}</div></div>}
        <div>
          <div className="muted" style={{ fontSize: 12 }}>Assigned</div>
          <div style={{ fontWeight: 600 }}>{c.assignedAdmin ? c.assignedAdmin.name || "Admin" : "Nobody yet"}</div>
        </div>
        <div className="spacer" style={{ flex: 1 }} />
        {c.status === "open" && (!c.assignedAdmin || d.me.supervisor) && c.assignedAdmin?.id !== d.me.id && (
          <button className="btn btn-primary" disabled={busy} onClick={() => run(() => adminApi.assignCase(c.id), "Case assigned to you")}>Assign to me</button>
        )}
        <Link className="btn btn-outline" to={`/requests/v2/${c.cardId}`}>Open card timeline</Link>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.15fr 1fr", gap: 16, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 16 }}>
          <Accounts d={d} />
          <Contacts d={d} canWork={canWork} busy={busy} run={run} />
          <EvidenceCard d={d} busy={busy} run={run} />
        </div>
        <div style={{ display: "grid", gap: 16 }}>
          {c.status === "open" ? <OutcomeForm d={d} busy={busy} run={run} /> : <OutcomeView d={d} />}
          <Appeals d={d} busy={busy} run={run} />
          <div className="card">
            <strong>Restrictions and rest</strong>
            {d.restrictions.length === 0 ? <div className="muted" style={{ fontSize: 13, marginTop: 8 }}>No restriction applied in this case.</div> : d.restrictions.map((x) => (
              <div key={x.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", borderBottom: "1px solid var(--border)", fontSize: 13 }}>
                <span style={{ textTransform: "capitalize", fontWeight: 600 }}>{x.role}</span>
                <span className="muted">until {when(x.until)}</span>
                {x.liftedAt ? <span className="badge badge-muted">Lifted</span> : <span className="badge badge-coral">In force</span>}
                {x.appeal ? <span className="badge badge-amber">Appeal {x.appeal.status}</span> : null}
                <div style={{ flex: 1 }} />
                {!x.liftedAt && <button className="btn btn-outline btn-sm" disabled={busy} onClick={async () => { if (await confirm({ title: "Lift this restriction?", message: "The party can use the app normally again at once.", confirmLabel: "Lift" })) run(() => adminApi.liftRestriction(x.id, "Lifted from the case page"), "Restriction lifted"); }}>Lift</button>}
              </div>
            ))}
            {d.presumedRest && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: 13 }}>
                <span>Donor presumed Not Eligible until <strong>{when(d.presumedRest.until)}</strong></span>
                <div style={{ flex: 1 }} />
                <button className="btn btn-outline btn-sm" disabled={busy} onClick={async () => { if (await confirm({ title: "Lift the presumed rest early?", message: "The donor can receive requests again. The blood bank still decides medical eligibility.", confirmLabel: "Lift rest" })) run(() => adminApi.liftPresumedRest(c.id), "Presumed rest lifted"); }}>Lift rest early</button>
              </div>
            )}
          </div>
          <div className="card">
            <strong>Evidence retention</strong>
            <div className="muted" style={{ fontSize: 13, marginTop: 8 }}>
              {c.legalHold ? "Legal hold: files are kept until the hold is cleared." : c.retainUntil ? `Files are deleted on ${when(c.retainUntil)} (12 months after closure).` : "Files are kept while the case or an appeal is open."}
            </div>
            {d.me.supervisor && (
              <button className="btn btn-outline btn-sm" style={{ marginTop: 10 }} disabled={busy} onClick={() => run(() => adminApi.setCaseLegalHold(c.id, !c.legalHold), c.legalHold ? "Legal hold cleared" : "Legal hold set")}>
                {c.legalHold ? "Clear legal hold" : "Set legal hold"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

type RunFn = (p: () => Promise<unknown>, ok: string) => Promise<boolean>;

/** Where a party's latest account comes from: any of these means they are not silent. */
function accountFrom(d: Detail, p: Party): string | null {
  if (d.statements.some((s) => s.role === p)) return "statement";
  if (d.failure?.reportedBy === p) return "failure report";
  if (d.failure?.response?.role === p) return "reply to the failure report";
  return null;
}

function Accounts({ d }: { d: Detail }) {
  const rows: { title: string; s: Statement }[] = [];
  if (d.failure) {
    rows.push({ title: `Failure report by the ${d.failure.reportedBy}`, s: { ...d.failure, role: d.failure.reportedBy } });
    if (d.failure.response) rows.push({ title: `Reply by the ${d.failure.response.role}`, s: d.failure.response });
  }
  for (const s of d.statements) rows.push({ title: `Needs Attention statement · ${s.role}`, s });
  return (
    <div className="card">
      <strong>What each party says</strong>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, margin: "12px 0" }}>
        {(["seeker", "donor"] as Party[]).map((p) => (
          <div key={p} style={{ padding: 10, borderRadius: 10, background: "var(--surface-alt)" }}>
            <div className="muted" style={{ fontSize: 12, textTransform: "capitalize" }}>{p}{d.silent.includes(p) ? " · silent" : ""}</div>
            <div style={{ fontWeight: 600 }}>{d.positions[p] ? KIND[d.positions[p]!] : "No account yet"}</div>
            {accountFrom(d, p) ? <div className="faint" style={{ fontSize: 11.5 }}>From their {accountFrom(d, p)}</div> : null}
          </div>
        ))}
      </div>
      {rows.length === 0 ? <div className="muted" style={{ fontSize: 13 }}>No report or statement yet.</div> : rows.map((x, i) => (
        <div key={i} style={{ padding: "8px 0", borderTop: "1px solid var(--border)", fontSize: 13 }}>
          <div style={{ fontWeight: 600 }}>{x.title}: {KIND[x.s.kind]}</div>
          {x.s.details ? <div style={{ margin: "4px 0", whiteSpace: "pre-wrap" }}>{x.s.details}</div> : null}
          <div className="faint" style={{ fontSize: 11.5 }}>{when(x.s.at)} · {x.s.via.replace(/_/g, " ")}</div>
        </div>
      ))}
    </div>
  );
}

function Contacts({ d, canWork, busy, run }: { d: Detail; canWork: boolean; busy: boolean; run: RunFn }) {
  const [form, setForm] = useState({ party: "donor", method: "call", result: "reached", note: "" });
  const c = d.case;
  return (
    <div className="card">
      <strong>Contact attempts</strong>
      <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>A party counts as silent only when every contact attempt went unanswered and they never gave their account. A failure report, a reply to one or a statement is an account. Only a silent party can be restricted.</div>
      <div style={{ marginTop: 10 }}>
        {c.contacts.length === 0 ? <div className="muted" style={{ fontSize: 13 }}>No contact logged yet.</div> : c.contacts.map((x) => (
          <div key={x.id} style={{ padding: "6px 0", borderBottom: "1px solid var(--border)", fontSize: 13 }}>
            <span style={{ textTransform: "capitalize", fontWeight: 600 }}>{x.party}</span> · {x.method} · {x.result === "reached" ? <span className="badge badge-teal">Reached</span> : <span className="badge badge-amber">No response</span>}
            {x.note ? <div style={{ marginTop: 2 }}>{x.note}</div> : null}
            <div className="faint" style={{ fontSize: 11.5 }}>{when(x.at)}{x.admin ? ` · ${x.admin.name}` : ""}</div>
          </div>
        ))}
      </div>
      {canWork && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginTop: 12 }}>
          <select className="select" value={form.party} onChange={(e) => setForm({ ...form, party: e.target.value })}><option value="seeker">Seeker</option><option value="donor">Donor</option></select>
          <select className="select" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>{["call", "chat", "sms", "email", "other"].map((m) => <option key={m} value={m}>{m}</option>)}</select>
          <select className="select" value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })}><option value="reached">Reached</option><option value="no_response">No response</option></select>
          <input className="input" style={{ gridColumn: "1 / 3" }} placeholder="Note (optional)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <button className="btn btn-outline" disabled={busy} onClick={async () => { if (await run(() => adminApi.logCaseContact(c.id, form), "Contact logged")) setForm({ ...form, note: "" }); }}>Log contact</button>
        </div>
      )}
    </div>
  );
}

function EvidenceCard({ d, busy, run }: { d: Detail; busy: boolean; run: RunFn }) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [tier, setTier] = useState("");
  const allowed = !!d.capacity;
  const open = async (e: Evidence) => {
    try {
      const res = await adminApi.openEvidence(d.case.id, e.id);
      window.open(res.data.url, "_blank", "noopener,noreferrer");
    } catch (err) { toast.error(errMsg(err)); }
  };
  return (
    <div className="card">
      <strong>Evidence</strong>
      <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>Strong: a facility record. Supporting: chat, photos, timeline. Files open for 5 minutes and every opening is logged. Parties never see each other's files.</div>
      <div style={{ marginTop: 10 }}>
        {d.evidence.length === 0 ? <div className="muted" style={{ fontSize: 13 }}>No files yet.</div> : d.evidence.map((e) => (
          <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", borderBottom: "1px solid var(--border)", fontSize: 13 }}>
            <Icon name="file" size={15} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 600, textTransform: "capitalize" }}>{e.byRole} · {e.stage}{e.deleted ? " · deleted" : ""}</div>
              <div className="faint" style={{ fontSize: 11.5 }}>{e.mimeType} · {kb(e.bytes)} · {when(e.at)}{e.note ? ` · ${e.note}` : ""}</div>
            </div>
            {allowed && !e.deleted ? (
              <>
                <select className="select" style={{ width: 130 }} value={e.tier || ""} disabled={busy} onChange={(ev) => run(() => adminApi.setEvidenceTier(d.case.id, e.id, ev.target.value || null), "Tier saved")}>
                  <option value="">Not tiered</option><option value="strong">Strong</option><option value="supporting">Supporting</option>
                </select>
                <button className="btn btn-outline btn-sm" onClick={() => open(e)}><Icon name="external" size={13} /> Open</button>
              </>
            ) : <span className="badge badge-muted">{e.tier || "Not tiered"}</span>}
          </div>
        ))}
      </div>
      {allowed && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
          <input className="input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          <select className="select" value={tier} onChange={(e) => setTier(e.target.value)}><option value="">Not tiered</option><option value="strong">Strong</option><option value="supporting">Supporting</option></select>
          <input className="input" placeholder="What is this file? (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn btn-outline" disabled={busy || !file} onClick={async () => { if (file && (await run(() => adminApi.addCaseEvidence(d.case.id, file, note, tier), "File added"))) { setFile(null); setNote(""); } }}>
            <Icon name="upload" size={14} /> Add file
          </button>
        </div>
      )}
      {d.evidenceAccess.length > 0 && (
        <details style={{ marginTop: 12 }}>
          <summary className="muted" style={{ fontSize: 12.5, cursor: "pointer" }}>Access log ({d.evidenceAccess.length})</summary>
          {d.evidenceAccess.map((a, i) => (
            <div key={i} className="faint" style={{ fontSize: 12, padding: "3px 0" }}>{when(a.at)} · {a.admin?.name || "Admin"} ({a.capacity}) · {a.action} · file #{a.evidenceId.slice(-6)}</div>
          ))}
        </details>
      )}
    </div>
  );
}

function OutcomeFields({ d, value, onChange, allowRestrict }: {
  d: Detail;
  value: { outcome: string; basis: string; verifiedDonationDate: string; note: string; restrict: string[] };
  onChange: (v: { outcome: string; basis: string; verifiedDonationDate: string; note: string; restrict: string[] }) => void;
  allowRestrict: boolean;
}) {
  const bases = d.outcomes.find((o) => o.status === value.outcome)?.bases || [];
  return (
    <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
      <Field label="Outcome">
        <select className="select" value={value.outcome} onChange={(e) => { const o = e.target.value; const b = d.outcomes.find((x) => x.status === o)?.bases || []; onChange({ ...value, outcome: o, basis: b[0] || "", restrict: [] }); }}>
          {d.outcomes.map((o) => <option key={o.status} value={o.status}>{o.name}</option>)}
        </select>
      </Field>
      <Field label="Basis" hint="One party's word alone is never enough. The server checks the statements and evidence tiers.">
        <select className="select" value={value.basis} onChange={(e) => onChange({ ...value, basis: e.target.value })}>
          {bases.map((b) => <option key={b} value={b}>{BASIS_LABEL[b] || b}</option>)}
        </select>
      </Field>
      {value.outcome === "completed_admin_verified" && (
        <Field label="Verified donation date (optional)" hint="The donor's 90 days run from this date, else from Donation Started.">
          <input className="input" type="date" value={value.verifiedDonationDate} onChange={(e) => onChange({ ...value, verifiedDonationDate: e.target.value })} />
        </Field>
      )}
      {allowRestrict && value.outcome === "closed_unverified" && (
        <Field label="Non-cooperation restriction (7 days)" hint={d.silent.length ? "Only parties recorded as silent can be restricted. Never automatic." : "No party is recorded as silent, so no restriction is possible."}>
          <div style={{ display: "flex", gap: 16 }}>
            {d.silent.map((p) => (
              <label key={p} style={{ display: "flex", gap: 6, alignItems: "center", textTransform: "capitalize" }}>
                <input type="checkbox" checked={value.restrict.includes(p)} onChange={(e) => onChange({ ...value, restrict: e.target.checked ? [...value.restrict, p] : value.restrict.filter((x) => x !== p) })} /> Restrict the {p}
              </label>
            ))}
          </div>
        </Field>
      )}
      <Field label="Note for the record (optional)">
        <textarea className="textarea" rows={3} value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} />
      </Field>
    </div>
  );
}

function OutcomeForm({ d, busy, run }: { d: Detail; busy: boolean; run: RunFn }) {
  const { confirm } = useConfirm();
  const first = d.outcomes[0];
  const [v, setV] = useState({ outcome: first?.status || "", basis: first?.bases[0] || "", verifiedDonationDate: "", note: "", restrict: [] as string[] });
  const name = useMemo(() => d.outcomes.find((o) => o.status === v.outcome)?.name || v.outcome, [d.outcomes, v.outcome]);
  if (!d.canDecide) {
    return (
      <div className="card">
        <strong>Outcome</strong>
        <div className="muted" style={{ fontSize: 13, marginTop: 8 }}>{d.case.assignedAdmin ? "Only the assigned Admin or a supervisor records the outcome." : "Assign the case to record the outcome."}</div>
      </div>
    );
  }
  const submit = async () => {
    if (!(await confirm({ title: `Record "${name}"?`, message: "The card closes with this exact status. Both parties are told and can appeal within 7 days.", confirmLabel: "Record outcome" }))) return;
    run(() => adminApi.decideCase(d.case.id, { ...v, verifiedDonationDate: v.verifiedDonationDate || undefined }), "Outcome recorded");
  };
  return (
    <div className="card">
      <strong>Record the outcome</strong>
      <OutcomeFields d={d} value={v} onChange={setV} allowRestrict />
      <button className="btn btn-primary" style={{ marginTop: 12 }} disabled={busy || !v.basis} onClick={submit}>Record outcome</button>
    </div>
  );
}

function OutcomeView({ d }: { d: Detail }) {
  const o = d.case.outcome;
  if (!o) return null;
  return (
    <div className="card">
      <strong>Outcome</strong>
      <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 12px", margin: "12px 0 0", fontSize: 13 }}>
        <dt className="muted">Status</dt><dd style={{ margin: 0, fontWeight: 600 }}>{o.name}</dd>
        <dt className="muted">Basis</dt><dd style={{ margin: 0 }}>{BASIS_LABEL[o.basis] || o.basis}</dd>
        {o.verifiedDonationDate && <><dt className="muted">Verified date</dt><dd style={{ margin: 0 }}>{new Date(o.verifiedDonationDate).toLocaleDateString()}</dd></>}
        <dt className="muted">Decided</dt><dd style={{ margin: 0 }}>{when(o.decidedAt)}{o.decidedBy ? ` · ${o.decidedBy.name}` : ""}</dd>
        <dt className="muted">Appeals until</dt><dd style={{ margin: 0 }}>{when(d.appealDeadline)}</dd>
        {o.note && <><dt className="muted">Note</dt><dd style={{ margin: 0, whiteSpace: "pre-wrap" }}>{o.note}</dd></>}
      </dl>
    </div>
  );
}

function Appeals({ d, busy, run }: { d: Detail; busy: boolean; run: RunFn }) {
  const appeals = d.case.appeals;
  const decidedByMe = d.case.outcome?.decidedBy?.id === d.me.id;
  const [openId, setOpenId] = useState<string | null>(null);
  const [v, setV] = useState({ outcome: "", basis: "", verifiedDonationDate: "", note: "", restrict: [] as string[] });
  if (appeals.length === 0) return null;
  return (
    <div className="card">
      <strong>Appeals</strong>
      {appeals.map((a) => (
        <div key={a.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--border)", fontSize: 13 }}>
          <div><span style={{ textTransform: "capitalize", fontWeight: 600 }}>{a.role}</span> · {when(a.at)} · <span className={`badge ${a.status === "pending" ? "badge-amber" : "badge-muted"}`}>{a.status}</span></div>
          <div style={{ margin: "4px 0", whiteSpace: "pre-wrap" }}>{a.reason}</div>
          {a.decidedBy && <div className="faint" style={{ fontSize: 11.5 }}>Decided by {a.decidedBy.name} · {when(a.decidedAt)}{a.newOutcome ? ` · changed to ${d.outcomes.find((o) => o.status === a.newOutcome)?.name || a.newOutcome}` : ""}</div>}
          {a.status === "pending" && (decidedByMe ? (
            <div className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>You recorded the outcome, so a different Admin must decide this appeal.</div>
          ) : openId === a.id ? (
            <>
              <OutcomeFields d={{ ...d, outcomes: d.outcomes.filter((o) => o.status !== d.case.outcome?.status) }} value={v} onChange={setV} allowRestrict={false} />
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button className="btn btn-primary btn-sm" disabled={busy || !v.outcome || !v.basis} onClick={() => run(() => adminApi.decideCaseAppeal(d.case.id, a.id, { decision: "change", outcome: v.outcome, basis: v.basis, verifiedDonationDate: v.verifiedDonationDate || undefined, note: v.note }), "Outcome changed")}>Change outcome</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setOpenId(null)}>Cancel</button>
              </div>
            </>
          ) : (
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => run(() => adminApi.decideCaseAppeal(d.case.id, a.id, { decision: "uphold" }), "Appeal decided: outcome stays")}>Keep the outcome</button>
              <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => { const o = d.outcomes.find((x) => x.status !== d.case.outcome?.status); setV({ outcome: o?.status || "", basis: o?.bases[0] || "", verifiedDonationDate: "", note: "", restrict: [] }); setOpenId(a.id); }}>Change the outcome…</button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
