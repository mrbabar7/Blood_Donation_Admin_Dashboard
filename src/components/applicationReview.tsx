import React, { useEffect, useRef, useState } from "react";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useLiveRefresh } from "../context/useLiveRefresh";
import Icon from "../ui/Icon";
import { Field, useLoad } from "../ui/kit";
import { Modal, useToast } from "../ui/overlays";
import { dayTime, errMsg, fmtDate } from "../ui/format";
import { Doctor, Services } from "../pages/bloodBankForm";
import { Suspension } from "./OrganizationStanding";

// What the review pages share: the shape of an application, loading it, acting on it, and
// the dialogs of a review.

export type Check = { result?: "passed" | "failed" | null; note?: string; method?: string; reference?: string; byName?: string; at?: string };
export type Video = {
  status: "not_scheduled" | "scheduled" | "passed" | "failed" | "no_show"; scheduledAt?: string | null; method?: string; link?: string;
  instructions?: string; notes?: string; confirmations?: Record<string, boolean>; outcomeAt?: string | null; byName?: string;
};
export type ApplicationDocument = { id: string; kind: string; status: string; mimeType: string; bytes: number; originalName?: string; uploadedAt: string; endedAt?: string | null; erasedAt?: string | null };
export type Application = {
  id: string; type?: string; status: string; revision: number;
  form?: number; services?: Services; doctor?: Doctor; secondChecks?: string[];
  organization: Record<string, string> & { legalFormLabel: string };
  branch: Record<string, any>;
  representative: { fullName: string; designation: string; cnic: string; isOwner: boolean | null };
  licence: { number: string; issueDate: string; expiryDate: string; kind?: string; expired: boolean; authority: { code: string; name: string } | null };
  documents: ApplicationDocument[];
  reviewFlags: { code: string; detail: string; related: { branchName: string; address: string; organizationName: string; status: string } | null }[];
  twoPersonApproval: boolean;
  review: {
    assignedTo: string | null; assignedName: string; checks: Record<string, Check>; video: Video;
    corrections: { section: string; field: string; reason: string }[]; correctionMessage: string;
    rejection: { reasons: string[]; note: string }; decidedAt: string | null; decidedByName: string;
    approval?: { requestedBy: string | null; requestedByName: string; requestedAt: string | null };
    sentBack?: { by: string | null; byName: string; at: string | null; reason: string };
  };
  requiredChecks: string[];
  approvalBlockers: { code: string; message: string; check?: string }[];
  organizationRecord: { id: string; status: string; standing?: string; verifiedAt: string | null; suspension: Suspension } | null;
  history: { type: string; actorType: string; at: string; data: Record<string, any> }[];
  submittedAt: string; resubmittedAt: string | null;
};
export type ReviewConfig = {
  checks: { key: string; label: string; help: string; needsMethod: boolean }[];
  pbtaMethods: { key: string; label: string }[];
  methodsByAuthority?: Record<string, { key: string; label: string }[]>;
  videoMethods: { key: string; label: string }[];
  videoConfirmations: { key: string; label: string }[];
  rejectionReasons: { key: string; label: string }[];
  correctable: Record<string, string[]>;
  /** The lines a blood bank's checks are shown in, each with the checks it stands for. */
  bloodBankChecks?: { key: string; label: string; checks: string[] }[];
  secondChecks?: { key: string; label: string }[];
};

export const DOC_LABEL: Record<string, string> = {
  licence: "Licence copy", legal_registration: "Proof of legal registration", cnic_front: "CNIC (front)",
  cnic_back: "CNIC (back)", authorization_letter: "Authorization letter",
};
export const SECTION_LABEL: Record<string, string> = {
  organization: "Organization", branch: "Main branch", representative: "Representative", licence: "Licence", documents: "Documents",
  services: "Services", doctor: "Responsible doctor",
};
export const FIELD_LABEL: Record<string, string> = {
  legalName: "Legal name", tradingName: "Public name", legalForm: "Legal form", registrationNumber: "Registration number",
  registrationAuthority: "Registering authority", name: "Branch name", phone: "Phone", province: "Province", city: "City",
  fullAddress: "Address", location: "Map pin", hours: "Opening hours", operatingDays: "Opening days", fullName: "Full name",
  designation: "Designation", cnic: "CNIC number", isOwner: "Owner or representative", number: "Licence number",
  issueDate: "Issue date", expiryDate: "Expiry date", kind: "Kind of licence", components: "Blood components", facilities: "Facilities",
  parentHospital: "Hospital", email: "Email", website: "Website", secondPhone: "Second phone", pmdcNumber: "PMDC number", ...DOC_LABEL,
};
export const EVENT_LABEL: Record<string, string> = {
  created: "Application started", submitted: "Submitted", resubmitted: "Resubmitted with corrections", claimed: "Claimed for review",
  released: "Released back to the queue", check_recorded: "Check recorded", video_scheduled: "Video call scheduled",
  video_rescheduled: "Video call rescheduled", video_recorded: "Video call outcome recorded", corrections_requested: "Corrections requested",
  approved: "Approved", rejected: "Rejected", suspended: "Suspended", reinstated: "Reinstated", withdrawn: "Withdrawn by the applicant",
  document_viewed: "Document opened", document_uploaded: "Document uploaded", document_replaced: "Document replaced",
  document_removed: "Document removed", section_saved: "Details saved", licence_expiry_warning: "Licence expiry warning sent",
  approval_sent_back: "Approval sent back", identity_files_erased: "CNIC pictures deleted",
  approval_proposed: "Approval proposed", approval_withdrawn: "Approval proposal withdrawn",
  licence_renewed: "Licence renewed", reinstated_after_renewal: "Reinstated after licence renewal",
  ownership_transferred: "Ownership transferred",
};
export const clockText = (m?: number | null) => (m == null ? "" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
export const kb = (b: number) => (b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`);

/** One application with what a reviewer can do to it. Every action sends the revision it saw. */
export function useApplicationReview(id: string) {
  const { admin } = useAdminAuth();
  const toast = useToast();
  const load = useLoad<Application>(() => adminApi.orgApp(id).then((r) => r.data.application), [id]);
  const cfg = useLoad<ReviewConfig>(() => adminApi.orgAppConfig().then((r) => r.data.config), []);
  useLiveRefresh("verification", load.reload);
  const [app, setApp] = useState<Application | null>(null);
  const [busy, setBusy] = useState("");
  /** Why the last action was refused, so a dialog that stays open can say it too. */
  const [problem, setProblem] = useState("");
  const running = useRef(false);
  useEffect(() => { if (load.data) setApp(load.data); }, [load.data]);

  const run = async (label: string, fn: () => Promise<any>, done?: string) => {
    if (running.current) return false; // a second click before the first one is answered
    running.current = true;
    setBusy(label);
    setProblem("");
    try {
      const r = await fn();
      if (r?.data?.application) setApp(r.data.application);
      if (done) toast.success(done);
      return true;
    } catch (e: any) {
      const blockers = e?.response?.data?.errors?.blockers;
      const why = blockers ? blockers.map((b: any) => b.message).join(" · ") : errMsg(e);
      toast.error(why);
      setProblem(why);
      if (e?.response?.data?.code === "STALE") load.reload();
      return false;
    } finally { running.current = false; setBusy(""); }
  };
  const act = (action: Parameters<typeof adminApi.orgAppAction>[1], body: Record<string, unknown> = {}, done?: string) =>
    run(action, () => adminApi.orgAppAction(id, action, { revision: app?.revision, ...body }), done);

  const openDoc = async (doc: ApplicationDocument) => {
    const w = window.open("", "_blank");
    try {
      const r = await adminApi.orgAppDocumentLink(id, doc.id);
      if (w) { w.opener = null; w.location.href = r.data.link.url; } else window.location.href = r.data.link.url;
    } catch (e) { w?.close(); toast.error(errMsg(e)); }
  };
  const mine = app?.status === "in_review" && !!admin && String(app.review.assignedTo) === String(admin.id);
  return { load, app, setApp, config: cfg.data, mine, busy, problem, clearProblem: () => setProblem(""), run, act, openDoc };
}

export function KV({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(120px, 34%) 1fr", gap: "8px 14px", fontSize: 13.5 }}>
      {rows.map(([k, val]) => (
        <React.Fragment key={k}><div className="muted">{k}</div><div>{val || <span className="faint">Not provided</span>}</div></React.Fragment>
      ))}
    </div>
  );
}

export function CheckRow({ def, value, methods, editable, busy, onSave }: {
  def: ReviewConfig["checks"][number]; value: Check; methods: ReviewConfig["pbtaMethods"]; editable: boolean; busy: boolean;
  onSave: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const [note, setNote] = useState(value.note || "");
  const [method, setMethod] = useState(value.method || "");
  const [reference, setReference] = useState(value.reference || "");
  useEffect(() => { setNote(value.note || ""); setMethod(value.method || ""); setReference(value.reference || ""); }, [value.note, value.method, value.reference]);
  const tone = value.result === "passed" ? "badge-success" : value.result === "failed" ? "badge-coral" : "badge-muted";
  return (
    <div style={{ padding: "10px 0", borderTop: "1px solid var(--border)" }}>
      <div className="row"><strong style={{ fontSize: 13.5 }}>{def.label}</strong><div className="spacer" /><span className={`badge ${tone}`}>{value.result === "passed" ? "Passed" : value.result === "failed" ? "Failed" : "Not checked"}</span></div>
      <div className="faint" style={{ fontSize: 12, margin: "3px 0 6px" }}>{def.help}</div>
      {value.at && <div className="faint" style={{ fontSize: 12 }}>{value.byName}, {fmtDate(value.at, true)}{value.note ? ` · ${value.note}` : ""}{value.method ? ` · ${methods.find((m) => m.key === value.method)?.label}${value.reference ? ` (${value.reference})` : ""}` : ""}</div>}
      {editable && (
        <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
          {def.needsMethod && (
            <div className="row" style={{ gap: 6 }}>
              <select className="select" value={method} onChange={(e) => setMethod(e.target.value)}><option value="">How was it confirmed?</option>{methods.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select>
              <input className="input" placeholder="Reference (optional)" value={reference} maxLength={120} onChange={(e) => setReference(e.target.value)} />
            </div>
          )}
          <input className="input" placeholder="Note (required when failed)" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
          <div className="row" style={{ gap: 6 }}>
            <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => onSave({ result: "passed", note, method, reference })}><Icon name="check" size={14} />Passed</button>
            <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => onSave({ result: "failed", note, method, reference })}><Icon name="x" size={14} />Failed</button>
            {value.result && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onSave({ result: null })}>Clear</button>}
          </div>
        </div>
      )}
    </div>
  );
}

export function SendBackModal({ open, busy, onClose, onSubmit }: { open: boolean; busy: boolean; onClose: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  useEffect(() => { if (open) setReason(""); }, [open]);
  return (
    <Modal open={open} title="Send back to the reviewer" onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || reason.trim().length < 10} onClick={() => onSubmit(reason.trim())}>{busy ? "Sending…" : "Send back"}</button></>}>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Nothing is approved. The reviewer sees your reason and can propose it again. Then only you or a platform admin can confirm it. The applicant doesn't see this.</p>
      <Field label="What should the reviewer look at again?" hint="At least 10 characters."><textarea className="textarea" rows={3} maxLength={1000} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </Modal>
  );
}

// Only the new blood bank form has these.
const NEW_FORM_ONLY = ["services", "doctor", "licence.kind"];

export function CorrectionsModal({ open, newForm, config, busy, onClose, onSubmit }: {
  open: boolean; newForm: boolean; config: ReviewConfig; busy: boolean; onClose: () => void;
  onSubmit: (items: { section: string; field: string; reason: string }[], message: string) => void;
}) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  useEffect(() => { if (open) { setPicked({}); setMessage(""); } }, [open]);
  const items = Object.entries(picked).map(([k, reason]) => { const [section, field] = k.split("."); return { section, field, reason }; });
  const ready = items.length > 0 && items.every((i) => i.reason.trim().length >= 5);
  return (
    <Modal open={open} wide title="Request corrections" onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!ready || busy} onClick={() => onSubmit(items, message.trim())}>{busy ? "Sending…" : `Send ${items.length || ""} item${items.length === 1 ? "" : "s"} back`}</button></>}>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Pick what the applicant must change and say why. They can only edit these items; everything else stays locked.</p>
      <div style={{ display: "grid", gap: 12, maxHeight: "55vh", overflowY: "auto" }}>
        {Object.entries(config.correctable).filter(([section]) => newForm || !NEW_FORM_ONLY.includes(section)).map(([section, fields]) => (
          <div key={section}>
            <strong style={{ fontSize: 13 }}>{SECTION_LABEL[section] || section}</strong>
            {fields.filter((field) => newForm || !NEW_FORM_ONLY.includes(`${section}.${field}`)).map((field) => {
              const key = `${section}.${field}`;
              const on = key in picked;
              return (
                <div key={key} style={{ marginTop: 6 }}>
                  <label className="row" style={{ gap: 8, fontSize: 13.5, cursor: "pointer" }}>
                    <input type="checkbox" checked={on} onChange={(e) => setPicked((p) => { const n = { ...p }; if (e.target.checked) n[key] = ""; else delete n[key]; return n; })} />
                    {FIELD_LABEL[field] || field}
                  </label>
                  {on && <input className="input" style={{ marginTop: 4 }} placeholder="Reason the applicant will see" maxLength={300} value={picked[key]} onChange={(e) => setPicked((p) => ({ ...p, [key]: e.target.value }))} />}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <Field label="Message to the applicant (optional)"><textarea className="textarea" rows={2} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
    </Modal>
  );
}

export function RejectModal({ open, config, busy, onClose, onSubmit }: {
  open: boolean; config: ReviewConfig; busy: boolean; onClose: () => void; onSubmit: (reasons: string[], note: string) => void;
}) {
  const [reasons, setReasons] = useState<string[]>([]);
  const [note, setNote] = useState("");
  useEffect(() => { if (open) { setReasons([]); setNote(""); } }, [open]);
  const ready = reasons.length > 0 && note.trim().length >= 10;
  return (
    <Modal open={open} title="Reject this application" onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-danger-solid" disabled={!ready || busy} onClick={() => onSubmit(reasons, note.trim())}>{busy ? "Rejecting…" : "Reject"}</button></>}>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>This is final for this application. The applicant sees the reasons and your note, and can start a new application.</p>
      <div style={{ display: "grid", gap: 6, marginBottom: 12 }}>
        {config.rejectionReasons.map((r) => (
          <label key={r.key} className="row" style={{ gap: 8, fontSize: 13.5, cursor: "pointer" }}>
            <input type="checkbox" checked={reasons.includes(r.key)} onChange={(e) => setReasons((x) => (e.target.checked ? [...x, r.key] : x.filter((k) => k !== r.key)))} />{r.label}
          </label>
        ))}
      </div>
      <Field label="Note to the applicant" hint="At least 10 characters. Say what was wrong and what they can do."><textarea className="textarea" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}

/** A line inside a dialog: why it can't be saved, or what to know first. */
function DialogNote({ tone, children }: { tone: "amber" | "coral"; children: React.ReactNode }) {
  return <div role="alert" className={`badge-${tone}`} style={{ borderRadius: 10, padding: "10px 12px", fontSize: 13.5, lineHeight: 1.45 }}>{children}</div>;
}

/** What a date and time input takes: this computer's own time, to the minute. */
const localInput = (iso?: string | null) => { if (!iso) return ""; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

export function ScheduleModal({ open, config, video, busy, problem, onClose, onSubmit, authority }: {
  authority?: string; open: boolean; config: ReviewConfig; video?: Video; busy: boolean; problem?: string; onClose: () => void; onSubmit: (body: Record<string, unknown>) => void;
}) {
  const again = !!video && video.status !== "not_scheduled";
  const usual = `Please join from the ${authority === "PES" ? "station" : authority === "PHC" ? "hospital" : "branch"} with your original CNIC and ${authority === "PES" ? "Rescue 1122 registration" : authority === "PHC" ? "PHC licence" : "PBTA licence"}.`;
  const [when, setWhen] = useState("");
  const [method, setMethod] = useState("google_meet");
  const [link, setLink] = useState("");
  const [instructions, setInstructions] = useState(usual);
  // Another time keeps how the call is held; only the time is asked for again.
  useEffect(() => {
    if (!open) return;
    setWhen("");
    setMethod((again && video?.method) || "google_meet");
    setLink((again && video?.link) || "");
    setInstructions((again && video?.instructions) || usual);
  }, [open]);
  const ready = !!when && (method === "whatsapp_video" || /^https:\/\//.test(link));
  return (
    <Modal open={open} title={again ? "Change the time of the call" : "Schedule the video verification call"} onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!ready || busy} onClick={() => onSubmit({ scheduledAt: new Date(when).toISOString(), method, link: link.trim(), instructions: instructions.trim() })}>{busy ? "Scheduling…" : "Schedule and notify"}</button></>}>
      <div style={{ display: "grid", gap: 12 }}>
        {problem && <DialogNote tone="coral">{problem}</DialogNote>}
        <Field label="Date and time" hint="Your local time, at least a minute from now. Agree it with the applicant first."><input className="input" type="datetime-local" min={localInput(new Date(Date.now() + 60000).toISOString())} value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
        <Field label="How"><select className="select" value={method} onChange={(e) => setMethod(e.target.value)}>{config.videoMethods.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select></Field>
        <Field label={method === "whatsapp_video" ? "Link (optional for WhatsApp)" : "Meeting link"}><input className="input" placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} /></Field>
        <Field label="Instructions for the applicant"><textarea className="textarea" rows={2} maxLength={500} value={instructions} onChange={(e) => setInstructions(e.target.value)} /></Field>
        <div className="faint" style={{ fontSize: 12 }}>The call is not recorded. Record only the outcome and notes.</div>
      </div>
    </Modal>
  );
}

// The server takes a result from this long before the booked time.
const EARLY_MS = 15 * 60 * 1000;

export function OutcomeModal({ open, config, video, busy, problem, onClose, onSubmit, onReschedule }: {
  open: boolean; config: ReviewConfig; video?: Video; busy: boolean; problem?: string; onClose: () => void; onSubmit: (body: Record<string, unknown>) => void; onReschedule: () => void;
}) {
  const [outcome, setOutcome] = useState<"passed" | "failed" | "no_show">("passed");
  const [conf, setConf] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState("");
  const [, tick] = useState(0);
  useEffect(() => { if (open) { setOutcome("passed"); setConf({}); setNotes(""); } }, [open]);
  // An open dialog notices by itself when the time has come.
  useEffect(() => { if (!open) return; const id = setInterval(() => tick((n) => n + 1), 15000); return () => clearInterval(id); }, [open]);
  const from = video?.scheduledAt ? new Date(video.scheduledAt).getTime() - EARLY_MS : 0;
  const early = outcome !== "no_show" && Date.now() < from;
  const unticked = config.videoConfirmations.filter((c) => !conf[c.key]).length;
  const ready = !early && (outcome === "passed" ? unticked === 0 : outcome === "failed" ? notes.trim().length >= 5 : true);
  return (
    <Modal open={open} title="Record the call outcome" onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!ready || busy} onClick={() => onSubmit({ outcome, confirmations: conf, notes: notes.trim() })}>{busy ? "Saving…" : "Save outcome"}</button></>}>
      <div style={{ display: "grid", gap: 12 }}>
        {early && (
          <DialogNote tone="amber">
            This call is booked for {dayTime(video!.scheduledAt)}. Its result can be saved from {dayTime(new Date(from))}. If the call already took place, change the booked time first.
            <div style={{ marginTop: 8 }}><button className="btn btn-outline btn-sm" onClick={onReschedule}>Change the time</button></div>
          </DialogNote>
        )}
        {problem && <DialogNote tone="coral">{problem}</DialogNote>}
        <div className="seg">{(["passed", "failed", "no_show"] as const).map((o) => <button key={o} className={outcome === o ? "on" : ""} onClick={() => setOutcome(o)}>{{ passed: "Passed", failed: "Failed", no_show: "Didn't join" }[o]}</button>)}</div>
        {outcome !== "no_show" && (
          <div style={{ display: "grid", gap: 6 }}>
            {config.videoConfirmations.map((c) => (
              <label key={c.key} className="row" style={{ gap: 8, fontSize: 13.5, cursor: "pointer" }}>
                <input type="checkbox" checked={!!conf[c.key]} onChange={(e) => setConf((x) => ({ ...x, [c.key]: e.target.checked }))} />{c.label}
              </label>
            ))}
            {outcome === "passed" && unticked > 0 && <div className="faint" style={{ fontSize: 12 }}>A passed call needs all {config.videoConfirmations.length}.</div>}
          </div>
        )}
        <Field label={outcome === "failed" ? "What went wrong" : "Notes (optional)"} hint={outcome === "failed" ? "At least 5 characters." : undefined}><textarea className="textarea" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export function TransferModal({ open, busy, onClose, onSubmit }: {
  open: boolean; busy: boolean; onClose: () => void; onSubmit: (body: { contact: string; note: string }) => void;
}) {
  const [contact, setContact] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => { if (open) { setContact(""); setNote(""); } }, [open]);
  const ready = contact.trim().length >= 5 && note.trim().length >= 10;
  return (
    <Modal open={open} title="Start an ownership transfer" onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!ready || busy} onClick={() => onSubmit({ contact: contact.trim(), note: note.trim() })}>{busy ? "Starting…" : "Start transfer"}</button></>}>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>The new owner must have a verified account. They accept in the app with their CNIC and a signed ownership document, then two admins approve.</p>
      <div style={{ display: "grid", gap: 12 }}>
        <Field label="New owner's email or phone"><input className="input" value={contact} onChange={(e) => setContact(e.target.value)} /></Field>
        <Field label="Why the platform is starting this" hint="At least 10 characters. Kept in the audit log."><textarea className="textarea" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
