import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useLiveRefresh } from "../context/useLiveRefresh";
import Icon from "../ui/Icon";
import { Empty, Field, PageHeader, SkeletonRows, useLoad } from "../ui/kit";
import { Modal, useConfirm, useToast } from "../ui/overlays";
import { errMsg, fmtDate, timeAgo } from "../ui/format";
import { StandingActions, Suspension, standingBadge } from "../components/OrganizationStanding";
import { Doctor, LICENCE_KIND_LABEL, Services, doctorText, serviceRows } from "./bloodBankForm";
import { FLAG_LABEL, ORG_TYPE_LABEL, STATUS_BADGE } from "./OrganizationApplications";

// One Blood Bank application: everything the applicant sent, the reviewer's checks, the
// video verification call and the decision (feature F2). The server enforces every rule;
// buttons here are only enabled when the action can succeed.

type Check = { result?: "passed" | "failed" | null; note?: string; method?: string; reference?: string; byName?: string; at?: string };
type Video = {
  status: "not_scheduled" | "scheduled" | "passed" | "failed" | "no_show"; scheduledAt?: string | null; method?: string; link?: string;
  instructions?: string; notes?: string; confirmations?: Record<string, boolean>; outcomeAt?: string | null; byName?: string;
};
type Doc = { id: string; kind: string; status: string; mimeType: string; bytes: number; originalName?: string; uploadedAt: string; endedAt?: string | null; erasedAt?: string | null };
type App = {
  id: string; type?: string; status: string; revision: number;
  form?: number; newBloodBank?: boolean; services?: Services; doctor?: Doctor; secondChecks?: string[];
  organization: Record<string, string> & { legalFormLabel: string };
  branch: Record<string, any>;
  representative: { fullName: string; designation: string; cnic: string; isOwner: boolean | null };
  licence: { number: string; issueDate: string; expiryDate: string; kind?: string; expired: boolean; authority: { code: string; name: string } | null };
  documents: Doc[];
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
type Config = {
  checks: { key: string; label: string; help: string; needsMethod: boolean }[];
  pbtaMethods: { key: string; label: string }[];
  methodsByAuthority?: Record<string, { key: string; label: string }[]>;
  videoMethods: { key: string; label: string }[];
  videoConfirmations: { key: string; label: string }[];
  rejectionReasons: { key: string; label: string }[];
  correctable: Record<string, string[]>;
  secondChecks?: { key: string; label: string }[];
};

const DOC_LABEL: Record<string, string> = {
  licence: "Licence copy", legal_registration: "Proof of legal registration", cnic_front: "CNIC (front)",
  cnic_back: "CNIC (back)", authorization_letter: "Authorization letter",
};
const SECTION_LABEL: Record<string, string> = {
  organization: "Organization", branch: "Main branch", representative: "Representative", licence: "Licence", documents: "Documents",
  services: "Services", doctor: "Responsible doctor",
};
const FIELD_LABEL: Record<string, string> = {
  legalName: "Legal name", tradingName: "Public name", legalForm: "Legal form", registrationNumber: "Registration number",
  registrationAuthority: "Registering authority", name: "Branch name", phone: "Phone", province: "Province", city: "City",
  fullAddress: "Address", location: "Map pin", hours: "Opening hours", operatingDays: "Opening days", fullName: "Full name",
  designation: "Designation", cnic: "CNIC number", isOwner: "Owner or representative", number: "Licence number",
  issueDate: "Issue date", expiryDate: "Expiry date", kind: "Kind of licence", components: "Blood components", facilities: "Facilities",
  parentHospital: "Hospital", email: "Email", website: "Website", secondPhone: "Second phone", pmdcNumber: "PMDC number", ...DOC_LABEL,
};
const EVENT_LABEL: Record<string, string> = {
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
const clockText = (m?: number | null) => (m == null ? "" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
const kb = (b: number) => (b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`);

function KV({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(120px, 34%) 1fr", gap: "8px 14px", fontSize: 13.5 }}>
      {rows.map(([k, val]) => (
        <React.Fragment key={k}><div className="muted">{k}</div><div>{val || <span className="faint">Not provided</span>}</div></React.Fragment>
      ))}
    </div>
  );
}

function Section({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="row" style={{ marginBottom: 12 }}><h2 className="card-title">{title}</h2><div className="spacer" />{actions}</div>
      {children}
    </div>
  );
}

export default function OrganizationApplication() {
  const { id = "" } = useParams();
  const { admin } = useAdminAuth();
  const toast = useToast();
  const { confirm } = useConfirm();
  const load = useLoad<App>(() => adminApi.orgApp(id).then((r) => r.data.application), [id]);
  const cfg = useLoad<Config>(() => adminApi.orgAppConfig().then((r) => r.data.config), []);
  useLiveRefresh("verification", load.reload);
  const [app, setApp] = useState<App | null>(null);
  const [busy, setBusy] = useState("");
  const [modal, setModal] = useState<"" | "corrections" | "reject" | "schedule" | "outcome" | "transfer" | "confirm" | "sendBack">("");
  useEffect(() => { if (load.data) setApp(load.data); }, [load.data]);

  if (load.loading && !app) return <div className="card"><SkeletonRows rows={6} cols={2} /></div>;
  if (load.error && !app) return <div className="card"><Empty icon="alert" title="Couldn't load this application" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} /></div>;
  if (!app) return null;

  const mine = app.status === "in_review" && !!admin && String(app.review.assignedTo) === String(admin.id);
  const config = cfg.data;
  const run = async (label: string, fn: () => Promise<any>, done?: string) => {
    setBusy(label);
    try {
      const r = await fn();
      if (r?.data?.application) setApp(r.data.application);
      if (done) toast.success(done);
      return true;
    } catch (e: any) {
      const blockers = e?.response?.data?.errors?.blockers;
      toast.error(blockers ? blockers.map((b: any) => b.message).join(" · ") : errMsg(e));
      if (e?.response?.data?.code === "STALE") load.reload();
      return false;
    } finally { setBusy(""); }
  };
  const act = (action: Parameters<typeof adminApi.orgAppAction>[1], body: Record<string, unknown> = {}, done?: string) =>
    run(action, () => adminApi.orgAppAction(app.id, action, { revision: app.revision, ...body }), done);

  const openDoc = async (doc: Doc) => {
    const w = window.open("", "_blank");
    try {
      const r = await adminApi.orgAppDocumentLink(app.id, doc.id);
      if (w) { w.opener = null; w.location.href = r.data.link.url; } else window.location.href = r.data.link.url;
    } catch (e) { w?.close(); toast.error(errMsg(e)); }
  };

  const badge = STATUS_BADGE[app.status] || { label: app.status, cls: "badge-muted" };
  const org = app.organizationRecord;
  const suspended = org?.status === "suspended";
  const standing = app.status === "approved" ? standingBadge(org?.standing, org?.status) : null;
  const name = app.organization.tradingName || app.organization.legalName;
  const kind = ORG_TYPE_LABEL[app.type || "bloodbank"] || "Organization";
  const b = app.branch;
  const current = app.documents.filter((d) => d.status === "current");
  const earlier = app.documents.filter((d) => d.status !== "current" && d.status !== "erased");
  const erased = app.documents.filter((d) => d.status === "erased");
  const video = app.review.video;
  const approval = app.review.approval && app.review.approval.requestedBy ? app.review.approval : null;
  const proposedByMe = !!approval && String(approval.requestedBy) === String(admin?.id);
  const sentBack = app.review.sentBack && app.review.sentBack.by ? app.review.sentBack : null;
  // Once sent back, only the person who did that or a platform admin can confirm.
  const mayConfirm = !sentBack || String(sentBack.by) === String(admin?.id) || admin?.role === "platform_admin";
  const secondChecks = (app.secondChecks || []).map((key) => ({ key, label: config?.secondChecks?.find((c) => c.key === key)?.label || key }));
  const ownerLeft = suspended && org?.suspension.code === "owner_left";

  return (
    <div>
      <div style={{ marginBottom: 8 }}><Link to="/organization-applications" className="muted" style={{ fontSize: 13 }}>← Organization applications</Link></div>
      <PageHeader
        title={name}
        subtitle={`${kind} · ${b.city}, ${b.province} · submitted ${fmtDate(app.submittedAt)}${app.resubmittedAt ? `, corrected ${fmtDate(app.resubmittedAt)}` : ""}`}
        actions={
          <div className="row" style={{ gap: 8 }}>
            <span className={`badge ${(standing || badge).cls}`}>{(standing || badge).label}</span>
            {app.status === "submitted" && <button className="btn btn-primary" disabled={!!busy} onClick={() => act("claim", {}, "You're reviewing this application")}><Icon name="user" size={15} />Claim for review</button>}
            {app.status === "in_review" && !mine && <span className="muted" style={{ fontSize: 13 }}>{app.review.assignedName} is reviewing</span>}
            {app.status === "in_review" && (mine || admin?.role === "platform_admin") && (
              <button className="btn btn-outline" disabled={!!busy} onClick={async () => { if (await confirm({ title: "Release this application?", message: "It goes back to the New tab for anyone to claim. Your checks are kept." })) act("release", {}, "Released"); }}>Release</button>
            )}
          </div>
        }
      />

      {app.status === "in_review" && approval && (
        <div className="card" style={{ marginBottom: 14, borderColor: "var(--indigo, #4f46e5)" }}>
          <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}><Icon name="shield" size={16} />
            <div style={{ fontSize: 13.5, flex: 1 }}><strong>Approval proposed by {approval.requestedByName}</strong> {fmtDate(approval.requestedAt, true)}. A different admin must confirm it. Any change to the review withdraws the proposal.</div>
            {!proposedByMe && <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => setModal("sendBack")}>Send back</button>}
            {!proposedByMe && !mayConfirm && <span className="muted" style={{ fontSize: 13 }}>Only {sentBack?.byName} or a platform admin can confirm it.</span>}
            {!proposedByMe && mayConfirm && (
              <button className="btn btn-primary btn-sm" disabled={!!busy || app.approvalBlockers.length > 0}
                onClick={async () => { if (secondChecks.length) setModal("confirm"); else if (await confirm({ title: `Confirm approval of ${name}?`, message: `${approval.requestedByName} checked this application. Confirming makes it a verified ${kind.toLowerCase()} and notifies the owner.`, confirmLabel: "Confirm approval" })) act("approve/confirm", {}, "Approved"); }}>
                <Icon name="check" size={14} />Confirm approval
              </button>
            )}
            {(proposedByMe || admin?.role === "platform_admin") && (
              <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => act("approve/cancel", {}, "Proposal withdrawn")}>Withdraw proposal</button>
            )}
          </div>
        </div>
      )}
      {app.status === "in_review" && sentBack && (
        <div className="card" style={{ marginBottom: 14, borderColor: "var(--amber, #d97706)" }}>
          <div className="row" style={{ gap: 8, alignItems: "flex-start" }}><Icon name="alert" size={16} />
            <div style={{ fontSize: 13.5 }}><strong>Sent back by {sentBack.byName}</strong> {fmtDate(sentBack.at, true)}: {sentBack.reason}</div>
          </div>
        </div>
      )}
      {app.status === "in_review" && mine && app.approvalBlockers.length > 0 && (
        <div className="card" style={{ marginBottom: 14, borderColor: "var(--border)" }}>
          <div className="row" style={{ gap: 8, alignItems: "flex-start" }}><Icon name="info" size={16} />
            <div style={{ fontSize: 13.5 }}><strong>Before you can approve:</strong> {app.approvalBlockers.map((x) => x.message).join(" · ")}</div>
          </div>
        </div>
      )}
      {app.status === "changes_requested" && (
        <Section title="Waiting for the applicant's corrections">
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>{app.review.corrections.map((c) => <li key={`${c.section}.${c.field}`}><strong>{SECTION_LABEL[c.section]}: {FIELD_LABEL[c.field] || c.field}.</strong> {c.reason}</li>)}</ul>
          {app.review.correctionMessage && <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Message: {app.review.correctionMessage}</p>}
        </Section>
      )}
      {app.status === "rejected" && (
        <Section title="Rejected">
          <p style={{ margin: 0, fontSize: 13.5 }}>{app.review.rejection.reasons.map((r) => config?.rejectionReasons.find((x) => x.key === r)?.label || r).join(" ")}</p>
          <p className="muted" style={{ fontSize: 13 }}>Note to the applicant: {app.review.rejection.note}</p>
          <div className="faint" style={{ fontSize: 12 }}>By {app.review.decidedByName} on {fmtDate(app.review.decidedAt, true)}</div>
        </Section>
      )}
      {app.status === "approved" && org && (
        <Section
          title={standing && standing.label !== "Verified" ? standing.label : `Verified ${kind.toLowerCase()}`}
          actions={ownerLeft
            ? <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => setModal("transfer")}>Start ownership transfer</button>
            : <StandingActions applicationId={app.id} status={org.status} suspension={org.suspension} name={name} collections={!!app.newBloodBank} revision={app.revision}
                onDone={(a) => (a?.review ? setApp(a) : load.reload())} />}
        >
          <div style={{ fontSize: 13.5 }}>
            {suspended
              ? <>Suspended {fmtDate(org.suspension.at, true)}{org.suspension.code === "licence_expired" ? " automatically because the licence expired (it lifts when a licence renewal is approved)" : org.suspension.code === "owner_left" ? " because the owner's account is no longer active" : ""}: {org.suspension.reason}</>
              : <>Approved by {app.review.decidedByName} on {fmtDate(app.review.decidedAt, true)}.{org.standing === "licence_expired" ? " The licence of every branch has expired, so it is hidden and takes no requests. This is not a suspension: it ends when a licence renewal is approved." : org.standing === "paused" ? " Every branch is paused, so it takes no requests." : ""}</>}
          </div>
        </Section>
      )}

      <div className="grid grid-stack" style={{ gridTemplateColumns: "minmax(0, 1.25fr) minmax(0, 1fr)", gap: 14, alignItems: "start" }}>
        <div>
          {app.reviewFlags.length > 0 && (
            <Section title="Warnings">
              {app.reviewFlags.map((f, i) => (
                <div key={i} className="row" style={{ gap: 8, alignItems: "flex-start", fontSize: 13.5, marginBottom: 6 }}>
                  <span style={{ color: "var(--crimson)" }}><Icon name="alert" size={15} /></span>
                  <div><strong>{FLAG_LABEL[f.code] || f.code}.</strong> {f.related ? `${f.related.organizationName || "Another organization"}, ${f.related.branchName} (${f.related.address}), status ${f.related.status}.` : f.detail}</div>
                </div>
              ))}
            </Section>
          )}
          <Section title="Organization">
            <KV rows={[
              ["Legal name", app.organization.legalName], ["Public name", app.organization.tradingName], ["Legal form", app.organization.legalFormLabel],
              ["Registration number", app.organization.registrationNumber], ["Registering authority", app.organization.registrationAuthority],
            ]} />
          </Section>
          <Section title="Main branch">
            <KV rows={[
              ["Branch name", b.name], ["Phone", b.phone], ["Address", [b.fullAddress, b.city, b.province].filter(Boolean).join(", ")],
              ["Map pin", b.location ? <a href={`https://www.google.com/maps?q=${b.location.latitude},${b.location.longitude}`} target="_blank" rel="noreferrer">{b.location.latitude}, {b.location.longitude} <Icon name="external" size={12} /></a> : ""],
              ["Hours", b.open24h ? "Open 24 hours" : `${clockText(b.openMinutes)} to ${clockText(b.closeMinutes)}`],
              ["Days", (b.operatingDays || []).join(", ")],
            ]} />
          </Section>
          {app.services && (
            <Section title="Services">
              <KV rows={serviceRows(app.services)} />
            </Section>
          )}
          <Section title="Representative">
            <KV rows={[
              ["Full name", app.representative.fullName], ["Designation", app.representative.designation], ["CNIC", <span className="num">{app.representative.cnic}</span>],
              ["Role", app.representative.isOwner === true ? "Owner" : app.representative.isOwner === false ? "Authorized representative (letter required)" : ""],
            ]} />
          </Section>
          <Section title="Licence">
            <KV rows={[
              ["Issued by", app.licence.authority ? `${app.licence.authority.name} (${app.licence.authority.code})` : ""],
              ["Licence number", <span className="num">{app.licence.number}</span>], ["Issue date", fmtDate(app.licence.issueDate)],
              ["Expiry date", <>{fmtDate(app.licence.expiryDate)} {app.licence.expired && <span className="badge badge-coral">Expired</span>}</>],
              ...(app.form === 2 ? [["Kind", LICENCE_KIND_LABEL[app.licence.kind || ""] || ""], ["Responsible doctor", doctorText(app.doctor)]] as [string, React.ReactNode][] : []),
            ]} />
          </Section>
          <Section title="Documents">
            <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}><Icon name="lock" size={13} /> Each link works for 2 minutes on the device that opens it first, and every opening is recorded.</div>
            {current.map((d) => (
              <div key={d.id} className="row" style={{ padding: "8px 0", borderTop: "1px solid var(--border)" }}>
                <Icon name="file" size={16} />
                <div style={{ flex: 1, minWidth: 0 }}><strong style={{ fontSize: 13.5 }}>{DOC_LABEL[d.kind] || d.kind}</strong><div className="faint truncate" style={{ fontSize: 12 }}>{d.originalName} · {kb(d.bytes)} · {fmtDate(d.uploadedAt)}</div></div>
                <button className="btn btn-outline btn-sm" onClick={() => openDoc(d)}><Icon name="eye" size={14} />Open</button>
              </div>
            ))}
            {erased.length > 0 && <div className="faint" style={{ fontSize: 12.5, marginTop: 8 }}>The CNIC pictures were deleted {fmtDate(erased[0].erasedAt)}, to protect the person's identity. The identity check stays on record.</div>}
            {earlier.length > 0 && <details style={{ marginTop: 8 }}><summary className="muted" style={{ fontSize: 13, cursor: "pointer" }}>Earlier versions ({earlier.length})</summary>
              {earlier.map((d) => (
                <div key={d.id} className="row" style={{ padding: "6px 0" }}>
                  <div style={{ flex: 1, fontSize: 13 }}>{DOC_LABEL[d.kind] || d.kind} <span className="faint">({d.status}, {fmtDate(d.endedAt || d.uploadedAt)})</span></div>
                  <button className="btn btn-ghost btn-sm" onClick={() => openDoc(d)}>Open</button>
                </div>
              ))}
            </details>}
          </Section>
        </div>

        <div>
          <Section title="Checks">
            {!config ? <SkeletonRows rows={3} cols={1} /> : config.checks.filter((c) => app.requiredChecks.includes(c.key)).map((c) => (
              <CheckRow key={c.key} def={c} value={app.review.checks[c.key] || {}} methods={(app.licence.authority && config.methodsByAuthority?.[app.licence.authority.code]) || config.pbtaMethods} editable={mine} busy={busy === `check:${c.key}`}
                onSave={(body) => run(`check:${c.key}`, () => adminApi.orgAppCheck(app.id, c.key, { revision: app.revision, ...body }))} />
            ))}
          </Section>

          <Section title="Video verification" actions={mine && video.status !== "passed" ? (
            <div className="row" style={{ gap: 6 }}>
              <button className="btn btn-outline btn-sm" onClick={() => setModal("schedule")}>{video.status === "not_scheduled" ? "Schedule" : "Reschedule"}</button>
              {video.status === "scheduled" && <button className="btn btn-primary btn-sm" onClick={() => setModal("outcome")}>Record outcome</button>}
            </div>
          ) : undefined}>
            <div style={{ fontSize: 13.5 }}>
              {video.status === "not_scheduled" && <span className="muted">Not scheduled yet. The applicant is notified when you book it.</span>}
              {video.status !== "not_scheduled" && (
                <KV rows={[
                  ["Status", { scheduled: "Scheduled", passed: "Passed", failed: "Failed", no_show: "Applicant didn't join" }[video.status] || video.status],
                  ["When", fmtDate(video.scheduledAt, true)],
                  ["How", config?.videoMethods.find((m) => m.key === video.method)?.label || video.method],
                  ["Link", video.link ? <a href={video.link} target="_blank" rel="noreferrer">{video.link}</a> : ""],
                  ...(video.outcomeAt ? [["Outcome by", `${video.byName}, ${fmtDate(video.outcomeAt, true)}`] as [string, React.ReactNode]] : []),
                  ...(video.notes ? [["Notes", video.notes] as [string, React.ReactNode]] : []),
                ]} />
              )}
            </div>
          </Section>

          {mine && (
            <Section title="Decision">
              <div style={{ display: "grid", gap: 8 }}>
                <button className="btn btn-primary" disabled={!!busy || app.approvalBlockers.length > 0 || !!approval}
                  onClick={async () => {
                    const two = app.twoPersonApproval;
                    if (await confirm({
                      title: two ? `Propose approving ${name}?` : `Approve ${name}?`,
                      message: two ? "A different admin must confirm before it becomes verified. Any change you make after this withdraws the proposal." : `It becomes a verified ${kind.toLowerCase()} and the owner is notified. This is recorded in the audit log.`,
                      confirmLabel: two ? "Propose approval" : "Approve",
                    })) act("approve", {}, two ? "Proposed; waiting for a second admin" : "Approved");
                  }}>
                  <Icon name="check" size={15} />{app.twoPersonApproval ? (approval ? "Approval proposed" : "Propose approval") : "Approve"}
                </button>
                <button className="btn btn-outline" disabled={!!busy} onClick={() => setModal("corrections")}><Icon name="edit" size={15} />Request corrections</button>
                <button className="btn btn-danger" disabled={!!busy} onClick={() => setModal("reject")}><Icon name="ban" size={15} />Reject</button>
              </div>
            </Section>
          )}

          <Section title="History">
            <div style={{ display: "grid", gap: 8, maxHeight: 420, overflowY: "auto" }}>
              {[...app.history].reverse().map((h, i) => (
                <div key={i} style={{ fontSize: 13 }}>
                  <strong>{EVENT_LABEL[h.type] || h.type}</strong>
                  {h.type === "check_recorded" && ` · ${config?.checks.find((c) => c.key === h.data.check)?.label || h.data.check}: ${h.data.result ?? "cleared"}`}
                  {h.type === "document_viewed" && ` · ${DOC_LABEL[h.data.kind] || h.data.kind}`}
                  {h.type === "video_recorded" && ` · ${h.data.outcome}`}
                  <div className="faint" style={{ fontSize: 12 }}>{h.actorType === "admin" ? h.data.by : h.actorType === "system" ? "System" : "Applicant"} · {timeAgo(h.at)}</div>
                </div>
              ))}
            </div>
          </Section>
        </div>
      </div>

      <SecondDecisionModal open={modal === "confirm"} name={name} proposedBy={approval?.requestedByName || ""} checks={secondChecks} busy={busy === "approve/confirm"} onClose={() => setModal("")}
        onSubmit={async (confirmations) => { if (await act("approve/confirm", { confirmations }, "Approved")) setModal(""); }} />
      <SendBackModal open={modal === "sendBack"} busy={busy === "approve/send-back"} onClose={() => setModal("")}
        onSubmit={async (reason) => { if (await act("approve/send-back", { reason }, "Sent back to the reviewer")) setModal(""); }} />
      {config && <CorrectionsModal open={modal === "corrections"} newForm={app.form === 2} config={config} busy={busy === "corrections"} onClose={() => setModal("")}
        onSubmit={async (items, message) => { if (await act("corrections", { items, message }, "Sent back to the applicant")) setModal(""); }} />}
      {config && <RejectModal open={modal === "reject"} config={config} busy={busy === "reject"} onClose={() => setModal("")}
        onSubmit={async (reasons, note) => { if (await act("reject", { reasons, note }, "Application rejected")) setModal(""); }} />}
      {config && <ScheduleModal authority={app.licence.authority?.code} open={modal === "schedule"} config={config} busy={busy === "video"} onClose={() => setModal("")}
        onSubmit={async (body) => { if (await act("video", body, "Call scheduled; the applicant was notified")) setModal(""); }} />}
      {org && <TransferModal open={modal === "transfer"} busy={busy === "transfer"} onClose={() => setModal("")}
        onSubmit={async (body) => {
          const ok = await run("transfer", () => adminApi.startOwnershipTransfer(org.id, body), "Transfer started; the new owner was notified");
          if (ok) setModal("");
        }} />}
      {config && <OutcomeModal open={modal === "outcome"} config={config} busy={busy === "video/outcome"} onClose={() => setModal("")}
        onSubmit={async (body) => { if (await act("video/outcome", body, "Outcome recorded")) setModal(""); }} />}
    </div>
  );
}

function CheckRow({ def, value, methods, editable, busy, onSave }: {
  def: Config["checks"][number]; value: Check; methods: Config["pbtaMethods"]; editable: boolean; busy: boolean;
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

/** The second admin confirms each point with their own eyes before a blood bank goes live. */
function SecondDecisionModal({ open, name, proposedBy, checks, busy, onClose, onSubmit }: {
  open: boolean; name: string; proposedBy: string; checks: { key: string; label: string }[]; busy: boolean; onClose: () => void; onSubmit: (confirmations: Record<string, boolean>) => void;
}) {
  const [seen, setSeen] = useState<Record<string, boolean>>({});
  useEffect(() => { if (open) setSeen({}); }, [open]);
  return (
    <Modal open={open} title={`Confirm approval of ${name}?`} onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !checks.every((c) => seen[c.key])} onClick={() => onSubmit(seen)}>{busy ? "Saving…" : "Confirm approval"}</button></>}>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{proposedBy} checked this application. Look at these three points yourself. Confirming makes it public and tells the owner.</p>
      <div style={{ display: "grid", gap: 10 }}>
        {checks.map((c) => (
          <label key={c.key} className="row" style={{ gap: 8, fontSize: 13.5, cursor: "pointer", alignItems: "flex-start" }}>
            <input type="checkbox" checked={!!seen[c.key]} onChange={(e) => setSeen((x) => ({ ...x, [c.key]: e.target.checked }))} />{c.label}
          </label>
        ))}
      </div>
    </Modal>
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

function CorrectionsModal({ open, newForm, config, busy, onClose, onSubmit }: {
  open: boolean; newForm: boolean; config: Config; busy: boolean; onClose: () => void;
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

function RejectModal({ open, config, busy, onClose, onSubmit }: {
  open: boolean; config: Config; busy: boolean; onClose: () => void; onSubmit: (reasons: string[], note: string) => void;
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

function ScheduleModal({ open, config, busy, onClose, onSubmit, authority }: {
  authority?: string; open: boolean; config: Config; busy: boolean; onClose: () => void; onSubmit: (body: Record<string, unknown>) => void;
}) {
  const [when, setWhen] = useState("");
  const [method, setMethod] = useState("google_meet");
  const [link, setLink] = useState("");
  const [instructions, setInstructions] = useState(`Please join from the ${authority === "PES" ? "station" : authority === "PHC" ? "hospital" : "branch"} with your original CNIC and ${authority === "PES" ? "Rescue 1122 registration" : authority === "PHC" ? "PHC licence" : "PBTA licence"}.`);
  useEffect(() => { if (open) { setWhen(""); setLink(""); } }, [open]);
  const ready = !!when && (method === "whatsapp_video" || /^https:\/\//.test(link));
  return (
    <Modal open={open} title="Schedule the video verification call" onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!ready || busy} onClick={() => onSubmit({ scheduledAt: new Date(when).toISOString(), method, link: link.trim(), instructions: instructions.trim() })}>{busy ? "Scheduling…" : "Schedule and notify"}</button></>}>
      <div style={{ display: "grid", gap: 12 }}>
        <Field label="Date and time" hint="Your local time. Agree it with the applicant first."><input className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
        <Field label="How"><select className="select" value={method} onChange={(e) => setMethod(e.target.value)}>{config.videoMethods.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select></Field>
        <Field label={method === "whatsapp_video" ? "Link (optional for WhatsApp)" : "Meeting link"}><input className="input" placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} /></Field>
        <Field label="Instructions for the applicant"><textarea className="textarea" rows={2} maxLength={500} value={instructions} onChange={(e) => setInstructions(e.target.value)} /></Field>
        <div className="faint" style={{ fontSize: 12 }}>The call is not recorded. Record only the outcome and notes.</div>
      </div>
    </Modal>
  );
}

function OutcomeModal({ open, config, busy, onClose, onSubmit }: {
  open: boolean; config: Config; busy: boolean; onClose: () => void; onSubmit: (body: Record<string, unknown>) => void;
}) {
  const [outcome, setOutcome] = useState<"passed" | "failed" | "no_show">("passed");
  const [conf, setConf] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState("");
  useEffect(() => { if (open) { setOutcome("passed"); setConf({}); setNotes(""); } }, [open]);
  const allTicked = config.videoConfirmations.every((c) => conf[c.key]);
  const ready = outcome === "passed" ? allTicked : outcome === "failed" ? notes.trim().length >= 5 : true;
  return (
    <Modal open={open} title="Record the call outcome" onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!ready || busy} onClick={() => onSubmit({ outcome, confirmations: conf, notes: notes.trim() })}>{busy ? "Saving…" : "Save outcome"}</button></>}>
      <div style={{ display: "grid", gap: 12 }}>
        <div className="seg">{(["passed", "failed", "no_show"] as const).map((o) => <button key={o} className={outcome === o ? "on" : ""} onClick={() => setOutcome(o)}>{{ passed: "Passed", failed: "Failed", no_show: "Didn't join" }[o]}</button>)}</div>
        {outcome !== "no_show" && (
          <div style={{ display: "grid", gap: 6 }}>
            {config.videoConfirmations.map((c) => (
              <label key={c.key} className="row" style={{ gap: 8, fontSize: 13.5, cursor: "pointer" }}>
                <input type="checkbox" checked={!!conf[c.key]} onChange={(e) => setConf((x) => ({ ...x, [c.key]: e.target.checked }))} />{c.label}
              </label>
            ))}
          </div>
        )}
        <Field label={outcome === "failed" ? "What went wrong" : "Notes (optional)"}><textarea className="textarea" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function TransferModal({ open, busy, onClose, onSubmit }: {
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
