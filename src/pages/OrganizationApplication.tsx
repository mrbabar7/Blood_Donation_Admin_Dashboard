import React, { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import Icon from "../ui/Icon";
import { Empty, PageHeader, SkeletonRows } from "../ui/kit";
import { useConfirm } from "../ui/overlays";
import { fmtDate, timeAgo } from "../ui/format";
import { StandingActions, standingBadge } from "../components/OrganizationStanding";
import {
  CheckRow, CorrectionsModal, DOC_LABEL, EVENT_LABEL, FIELD_LABEL, KV, OutcomeModal, RejectModal, ScheduleModal, SECTION_LABEL, SendBackModal,
  TransferModal, clockText, kb, useApplicationReview,
} from "../components/applicationReview";
import { FLAG_LABEL, ORG_TYPE_LABEL, STATUS_BADGE } from "./OrganizationApplications";

// One application of an ambulance service or a hospital: everything the applicant sent, the
// reviewer's checks, the video verification call and the decision (feature F2). The server
// enforces every rule; buttons here are only enabled when the action can succeed.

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
  const { confirm } = useConfirm();
  const { load, app, setApp, config, mine, busy, problem, clearProblem, run, act, openDoc } = useApplicationReview(id);
  const [modal, setModal] = useState<"" | "corrections" | "reject" | "schedule" | "outcome" | "transfer" | "sendBack">("");
  useEffect(clearProblem, [modal]); // each dialog starts without the reason of the one before

  if (load.loading && !app) return <div className="card"><SkeletonRows rows={6} cols={2} /></div>;
  if (load.error && !app) return <div className="card"><Empty icon="alert" title="Couldn't load this application" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} /></div>;
  if (!app) return null;
  // Links in notifications lead here for every type; a blood bank is reviewed in its own area.
  if (app.type === "bloodbank") return <Navigate to={`/blood-banks/applications/${app.id}`} replace />;

  const badge = STATUS_BADGE[app.status] || { label: app.status, cls: "badge-muted" };
  const org = app.organizationRecord;
  const suspended = org?.status === "suspended";
  const standing = app.status === "approved" ? standingBadge(org?.standing, org?.status) : null;
  const name = app.organization.tradingName || app.organization.legalName;
  const kind = ORG_TYPE_LABEL[app.type || ""] || "Organization";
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
                onClick={async () => { if (await confirm({ title: `Confirm approval of ${name}?`, message: `${approval.requestedByName} checked this application. Confirming makes it a verified ${kind.toLowerCase()} and notifies the owner.`, confirmLabel: "Confirm approval" })) act("approve/confirm", {}, "Approved"); }}>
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
            : <StandingActions applicationId={app.id} status={org.status} suspension={org.suspension} name={name} collections={false} revision={app.revision}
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
            {erased.length > 0 && <div className="faint" style={{ fontSize: 12.5, marginTop: 8 }}>{erased.every((d) => d.kind.startsWith("cnic")) ? "The CNIC pictures were" : "This applicant's documents were"} deleted {fmtDate(erased[0].erasedAt)}, to protect the person's identity. The checks stay on record.</div>}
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

      <SendBackModal open={modal === "sendBack"} busy={busy === "approve/send-back"} onClose={() => setModal("")}
        onSubmit={async (reason) => { if (await act("approve/send-back", { reason }, "Sent back to the reviewer")) setModal(""); }} />
      {config && <CorrectionsModal open={modal === "corrections"} newForm={false} config={config} busy={busy === "corrections"} onClose={() => setModal("")}
        onSubmit={async (items, message) => { if (await act("corrections", { items, message }, "Sent back to the applicant")) setModal(""); }} />}
      {config && <RejectModal open={modal === "reject"} config={config} busy={busy === "reject"} onClose={() => setModal("")}
        onSubmit={async (reasons, note) => { if (await act("reject", { reasons, note }, "Application rejected")) setModal(""); }} />}
      {config && <ScheduleModal authority={app.licence.authority?.code} open={modal === "schedule"} config={config} video={app.review.video} problem={problem} busy={busy === "video"} onClose={() => setModal("")}
        onSubmit={async (body) => { if (await act("video", body, "Call scheduled; the applicant was notified")) setModal(""); }} />}
      {org && <TransferModal open={modal === "transfer"} busy={busy === "transfer"} onClose={() => setModal("")}
        onSubmit={async (body) => {
          const ok = await run("transfer", () => adminApi.startOwnershipTransfer(org.id, body), "Transfer started; the new owner was notified");
          if (ok) setModal("");
        }} />}
      {config && <OutcomeModal open={modal === "outcome"} config={config} video={app.review.video} problem={problem} onReschedule={() => setModal("schedule")} busy={busy === "video/outcome"} onClose={() => setModal("")}
        onSubmit={async (body) => { if (await act("video/outcome", body, "Outcome recorded")) setModal(""); }} />}
    </div>
  );
}
