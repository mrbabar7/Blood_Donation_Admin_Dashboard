import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import Icon from "../ui/Icon";
import { Empty, SkeletonRows } from "../ui/kit";
import { useConfirm } from "../ui/overlays";
import { dayMonth, dayTime, fmtDate } from "../ui/format";
import { StandingActions, standingBadge } from "../components/OrganizationStanding";
import {
  Application, ApplicationDocument, CheckRow, CorrectionsModal, DOC_LABEL, EVENT_LABEL, FIELD_LABEL, KV, OutcomeModal, RejectModal, ReviewConfig, ScheduleModal,
  SECTION_LABEL, SendBackModal, TransferModal, clockText, useApplicationReview,
} from "../components/applicationReview";
import { LICENCE_KIND_LABEL, doctorText, serviceRows } from "./bloodBankForm";
import { FLAG_LABEL, STATUS_BADGE } from "./OrganizationApplications";

// One blood bank's application, for the first reviewer and for the person who decides after
// them. The server enforces every rule; buttons here are only enabled when they can succeed.

type Tone = "passed" | "failed" | "todo";
type Line = { key: string; label: string; text: string; state: Tone; checks: string[] };
const PILL: Record<Tone, { label: string; cls: string }> = {
  passed: { label: "Passed", cls: "badge-success" }, failed: { label: "Failed", cls: "badge-coral" }, todo: { label: "To do", cls: "badge-amber" },
};
const NUMBERS = ["no", "one", "two", "three", "four", "five", "six"];
const ORDER = ["", "first", "second", "third", "fourth", "fifth"];
const inWords = (n: number) => NUMBERS[n] || String(n);

const addressOf = (app: Application) => [app.branch.fullAddress, app.branch.city].filter(Boolean).join(", ");

/** The five lines a reviewer proves, and the video call. */
function linesOf(app: Application, config: ReviewConfig): Line[] {
  const representative = app.representative.isOwner === false ? "CNIC and authorization letter match" : "CNIC matches";
  const text: Record<string, { passed: string; open: string }> = {
    licence: { passed: `Matches the uploaded certificate, expires ${dayMonth(app.licence.expiryDate)}`, open: `Number ${app.licence.number}, expires ${dayMonth(app.licence.expiryDate)}` },
    registration: { passed: "Name and number match", open: `Number ${app.organization.registrationNumber}, ${app.organization.registrationAuthority}` },
    doctor: { passed: "PMDC number checked by hand on the PMDC site", open: `${doctorText(app.doctor) || "No doctor given"}. Look the number up on the PMDC site.` },
    representative: { passed: representative, open: `${app.representative.fullName}, CNIC ${app.representative.cnic}` },
    location: { passed: "The pin and the address are the place on the licence", open: `${addressOf(app)}. Confirm on the call.` },
  };
  const lines: Line[] = (config.bloodBankChecks || []).map((g) => {
    const checks = g.checks.filter((k) => app.requiredChecks.includes(k));
    const results = checks.map((k) => app.review.checks[k]?.result);
    const state: Tone = results.some((r) => r === "failed") ? "failed" : results.every((r) => r === "passed") ? "passed" : "todo";
    const done = results.filter((r) => r === "passed").length;
    const note = checks.map((k) => app.review.checks[k]).find((c) => c?.result === "failed")?.note;
    return {
      key: g.key, label: g.label, checks, state,
      text: state === "passed" ? text[g.key]?.passed || "" : state === "failed" ? note || "Didn't pass" : `${text[g.key]?.open || ""}${done ? ` (${done} of ${checks.length} done)` : ""}`,
    };
  });
  const v = app.review.video;
  const all = config.videoConfirmations.length;
  const said = {
    not_scheduled: "Not booked yet",
    scheduled: `Booked for ${dayTime(v.scheduledAt)}`,
    passed: `Passed${v.outcomeAt ? ` on ${dayMonth(v.outcomeAt)}` : ""}${all ? `, all ${inWords(all)} confirmations recorded` : ""}`,
    failed: v.notes || "The call didn't pass",
    no_show: "They didn't join. Book another time.",
  }[v.status];
  return [...lines, { key: "video", label: "Video call", text: said, state: v.status === "passed" ? "passed" : v.status === "failed" ? "failed" : "todo", checks: [] }];
}

function Card({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className="card" aria-label={title} style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="row"><h2 className="card-title">{title}</h2><div className="spacer" />{actions}</div>
      {children}
    </section>
  );
}

function Note({ tone, children }: { tone: "amber" | "green" | "red" | "plain"; children: React.ReactNode }) {
  return <div className={`bb-note ${tone}`} role="status"><Icon name={tone === "green" ? "check" : tone === "plain" ? "info" : "alert"} size={20} /><div style={{ flex: 1, minWidth: 0 }}>{children}</div></div>;
}

function Documents({ app, onOpen }: { app: Application; onOpen: (d: ApplicationDocument) => void }) {
  const current = (kind: string) => app.documents.find((d) => d.kind === kind && d.status === "current");
  const front = current("cnic_front"), back = current("cnic_back");
  const rows: { label: string; parts: [string, ApplicationDocument][] }[] = [
    { label: "PBTA licence", parts: [["Open", current("licence")]] },
    { label: "Legal registration", parts: [["Open", current("legal_registration")]] },
    { label: "CNIC, both sides", parts: [["Front", front], ["Back", back]] },
    { label: "Authorization letter", parts: [["Open", current("authorization_letter")]] },
  ].map((r) => ({ ...r, parts: r.parts.filter((p): p is [string, ApplicationDocument] => !!p[1]) })).filter((r) => r.parts.length > 0);
  const earlier = app.documents.filter((d) => d.status !== "current" && d.status !== "erased");
  const erased = app.documents.find((d) => d.status === "erased");
  return (
    <Card title="Documents">
      {rows.map((r) => (
        <div key={r.label} className="bb-doc">
          <Icon name="file" size={20} /><span>{r.label}</span>
          {r.parts.map(([label, d]) => <button key={d.id} className="bb-open" aria-label={`${label === "Open" ? "Open" : `Open ${label.toLowerCase()} of`} ${r.label}`} onClick={() => onOpen(d)}>{label}</button>)}
        </div>
      ))}
      {erased && <div className="bb-small">{app.documents.some((d) => d.status === "erased" && !d.kind.startsWith("cnic")) ? "This applicant's documents were" : "The CNIC pictures were"} deleted on {fmtDate(erased.erasedAt)}, to protect the person's identity. The checks stay on record.</div>}
      {earlier.length > 0 && (
        <details>
          <summary className="bb-small" style={{ cursor: "pointer" }}>Earlier versions ({earlier.length})</summary>
          {earlier.map((d) => (
            <div key={d.id} className="bb-doc" style={{ marginTop: 8, fontSize: 14 }}>
              <span>{DOC_LABEL[d.kind] || d.kind} <span className="faint">({d.status} {fmtDate(d.endedAt || d.uploadedAt)})</span></span>
              <button className="bb-open" onClick={() => onOpen(d)}>Open</button>
            </div>
          ))}
        </details>
      )}
      <div className="bb-small">Every time a document is opened, it is logged.</div>
    </Card>
  );
}

function historyText(h: Application["history"][number], config: ReviewConfig) {
  const by = h.actorType === "admin" && h.data.by ? ` by ${h.data.by}` : "";
  if (h.type === "check_recorded") {
    const label = config.checks.find((c) => c.key === h.data.check)?.label || h.data.check;
    return `${label} ${h.data.result || "cleared"}${by}`;
  }
  if (h.type === "video_recorded") return `Video call: ${{ passed: "passed", failed: "failed", no_show: "they didn't join" }[h.data.outcome as string] || h.data.outcome}${by ? `, recorded${by}` : ""}`;
  if (h.type === "document_viewed") return `${DOC_LABEL[h.data.kind] || h.data.kind} opened${by}`;
  const said: Record<string, string> = { resubmitted: "Resubmitted after changes", corrections_requested: "Changes asked", claimed: "Review started", released: "Given back to the queue", approval_proposed: "Approval recommended", approval_withdrawn: "Recommendation taken back" };
  return `${said[h.type] || EVENT_LABEL[h.type] || h.type}${by}`;
}

function History({ app, config }: { app: Application; config: ReviewConfig }) {
  const [all, setAll] = useState(false);
  const rows = [...app.history].reverse();
  const shown = all ? rows : rows.slice(0, 6);
  return (
    <Card title="History">
      <div style={{ display: "grid", gap: 9, maxHeight: 460, overflowY: "auto" }}>
        {shown.length === 0 && <div className="bb-small">Nothing yet.</div>}
        {shown.map((h, i) => <div key={i} style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.4 }}>{dayTime(h.at)}. {historyText(h, config)}.</div>)}
      </div>
      {rows.length > 6 && <button className="bb-open" style={{ alignSelf: "flex-start" }} onClick={() => setAll((x) => !x)}>{all ? "Show less" : `Show all ${rows.length}`}</button>}
    </Card>
  );
}

const licenceRows = (app: Application): [string, React.ReactNode][] => [
  ["Issued by", app.licence.authority ? `${app.licence.authority.name} (${app.licence.authority.code})` : ""], ["Licence number", app.licence.number],
  ["Kind", LICENCE_KIND_LABEL[app.licence.kind || ""] || ""], ["Issue date", fmtDate(app.licence.issueDate)],
  ["Expiry date", <>{fmtDate(app.licence.expiryDate)} {app.licence.expired && <span className="badge badge-coral">Expired</span>}</>],
];
const registrationRows = (app: Application): [string, React.ReactNode][] => [
  ["Legal name", app.organization.legalName], ["Public name", app.organization.tradingName], ["Legal form", app.organization.legalFormLabel],
  ["Registration number", app.organization.registrationNumber], ["Registering authority", app.organization.registrationAuthority],
];
const representativeRows = (app: Application): [string, React.ReactNode][] => [
  ["Full name", app.representative.fullName], ["Designation", app.representative.designation], ["CNIC", app.representative.cnic],
  ["Role", app.representative.isOwner === true ? "Owner" : app.representative.isOwner === false ? "Authorized representative, letter required" : ""],
];
const branchRows = (app: Application): [string, React.ReactNode][] => {
  const b = app.branch;
  return [
    ["Branch", b.name], ["Address", [b.fullAddress, b.city, b.province].filter(Boolean).join(", ")],
    ["Map pin", b.location ? <a href={`https://www.google.com/maps?q=${b.location.latitude},${b.location.longitude}`} target="_blank" rel="noreferrer">Open the pin on the map</a> : ""],
  ];
};

function Answers({ app }: { app: Application }) {
  const b = app.branch;
  const parts: [string, [string, React.ReactNode][]][] = [
    ["Organization", registrationRows(app)],
    ["Main branch", [...branchRows(app), ["Phone", b.phone], ["Hours", b.open24h ? "Open 24 hours" : `${clockText(b.openMinutes)} to ${clockText(b.closeMinutes)}`], ["Days", (b.operatingDays || []).join(", ")]]],
    ["Services", serviceRows(app.services || {})],
    ["Licence and doctor", [...licenceRows(app), ["Responsible doctor", doctorText(app.doctor)]]],
    ["Representative", representativeRows(app)],
  ];
  return (
    <Card title="What the bank answered">
      {parts.map(([title, rows]) => (
        <details key={title} className="bb-line" style={{ paddingTop: 12 }}>
          <summary style={{ cursor: "pointer", fontSize: 15, fontWeight: 700 }}>{title}</summary>
          <div style={{ marginTop: 10 }}><KV rows={rows} /></div>
        </details>
      ))}
    </Card>
  );
}

export default function BloodBankReview() {
  const { id = "" } = useParams();
  const { admin } = useAdminAuth();
  const { confirm } = useConfirm();
  const { load, app, setApp, config, mine, busy, problem, clearProblem, run, act, openDoc } = useApplicationReview(id);
  const [modal, setModal] = useState<"" | "corrections" | "reject" | "schedule" | "outcome" | "transfer" | "sendBack">("");
  useEffect(clearProblem, [modal]); // each dialog starts without the reason of the one before
  const [shown, setShown] = useState("");
  const [seen, setSeen] = useState<Record<string, boolean>>({});
  // What was ticked belongs to the version that was on the screen.
  useEffect(() => { setSeen({}); }, [app?.revision]);

  if (load.error && !app) return <div className="card"><Empty icon="alert" title="Couldn't load this application" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} /></div>;
  if (!app || !config) return <div className="card"><SkeletonRows rows={6} cols={2} /></div>;

  const name = app.organization.tradingName || app.organization.legalName;
  const lines = linesOf(app, config);
  const left = lines.filter((l) => l.state !== "passed").length;
  const others = app.approvalBlockers.filter((b) => !["CHECK_PENDING", "CHECK_FAILED", "VIDEO_NOT_PASSED"].includes(b.code));
  const org = app.organizationRecord;
  const video = app.review.video;
  const reviewing = app.status === "in_review";
  const approval = reviewing && app.review.approval?.requestedBy ? app.review.approval : null;
  const proposedByMe = !!approval && String(approval.requestedBy) === String(admin?.id);
  const deciding = !!approval && !proposedByMe;
  const sentBack = reviewing && app.review.sentBack?.by ? app.review.sentBack : null;
  // Once sent back, only the person who did that or a platform admin can approve.
  const mayConfirm = !sentBack || String(sentBack.by) === String(admin?.id) || admin?.role === "platform_admin";
  const two = app.twoPersonApproval;

  const badge = approval ? { label: "Waiting for a second person", cls: "badge-amber" }
    : (app.status === "approved" && standingBadge(org?.standing, org?.status)) || (reviewing ? { label: "Under review", cls: "badge-indigo" } : STATUS_BADGE[app.status] || { label: app.status, cls: "badge-muted" });
  const [askedDay, askedTime] = approval ? [dayMonth(approval.requestedAt), dayTime(approval.requestedAt).split(", ")[1]] : ["", ""];
  const subtitle = deciding ? `${approval!.requestedByName} recommended approval on ${askedDay} at ${askedTime}. You are ${admin?.name}.`
    : proposedByMe ? `You recommended approval on ${askedDay} at ${askedTime}. A different person decides.`
    : `${app.branch.name}, ${app.branch.city}. Submitted ${dayMonth(app.resubmittedAt || app.submittedAt)}${app.resubmittedAt ? `, ${ORDER[app.history.filter((h) => h.type === "resubmitted").length + 1] || "another"} submission` : ""}.`;

  const secondText: Record<string, [string, string]> = {
    licence: ["Licence", "Number, holder, branch and expiry match the certificate"],
    video: ["Video call result", lines[lines.length - 1].text],
    location: ["Location", "The pin and the licence address are the same place"],
  };
  const second = (app.secondChecks || []).map((key) => ({ key, title: secondText[key]?.[0] || key, text: secondText[key]?.[1] || config.secondChecks?.find((c) => c.key === key)?.label || "" }));

  const recommend = async () => {
    if (await confirm({
      title: two ? `Recommend approving ${name}?` : `Approve ${name}?`,
      message: two ? "A different person then decides. Any change you make after this takes the recommendation back." : "It becomes public and the owner is told.",
      confirmLabel: two ? "Recommend approval" : "Approve",
    })) act("approve", {}, two ? "Recommended. A different person decides now" : "Approved");
  };

  const facts: Record<string, [string, React.ReactNode][]> = {
    licence: licenceRows(app), registration: registrationRows(app), representative: representativeRows(app), location: branchRows(app),
    doctor: [["Name", app.doctor?.fullName || ""], ["PMDC number", app.doctor?.pmdcNumber || ""]],
    video: video.status === "not_scheduled" ? [] : [
      ["When", dayTime(video.scheduledAt)], ["How", config.videoMethods.find((m) => m.key === video.method)?.label || video.method],
      ["Link", video.link ? <a href={video.link} target="_blank" rel="noreferrer">{video.link}</a> : "None"],
      ...(video.outcomeAt ? [["Recorded by", `${video.byName}, ${dayTime(video.outcomeAt)}`] as [string, React.ReactNode]] : []),
      ...(video.notes ? [["Notes", video.notes] as [string, React.ReactNode]] : []),
    ],
  };
  const methods = (app.licence.authority && config.methodsByAuthority?.[app.licence.authority.code]) || config.pbtaMethods;

  return (
    <div className="bb-stack">
      <div style={{ marginBottom: -8 }}><Link to="/blood-banks/applications" style={{ fontSize: 14, fontWeight: 700 }}>← Applications</Link></div>
      <div className="bb-head">
        <div className="who">
          <div className="name"><h1>{name}</h1><span className={`badge ${badge.cls}`}>{approval && <Icon name="clock" size={14} />}{badge.label}</span></div>
          <div className="sub">{subtitle}</div>
        </div>
        {app.status === "submitted" && <button className="btn btn-primary bb-btn" disabled={!!busy} onClick={() => act("claim", {}, "You're reviewing this application")}>Start the review</button>}
        {mine && !approval && (
          <>
            <button className="btn btn-outline bb-btn" disabled={!!busy} onClick={() => setModal("corrections")}>Ask for changes</button>
            <button className="btn btn-danger bb-btn" disabled={!!busy} onClick={() => setModal("reject")}>Reject</button>
            <button className="btn btn-primary bb-btn" disabled={!!busy || app.approvalBlockers.length > 0} onClick={recommend}>{two ? "Recommend approval" : "Approve"}</button>
          </>
        )}
        {deciding && (
          <>
            {admin?.role === "platform_admin" && <button className="btn btn-outline bb-btn" disabled={!!busy} onClick={() => act("approve/cancel", {}, "Recommendation taken back")}>Take it back</button>}
            <button className="btn btn-outline bb-btn" disabled={!!busy} onClick={() => setModal("sendBack")}>Send back with a reason</button>
            {mayConfirm && <button className="btn btn-primary bb-btn" disabled={!!busy || app.approvalBlockers.length > 0 || !second.every((c) => seen[c.key])} onClick={() => act("approve/confirm", { confirmations: seen }, "Approved and public")}>Approve and publish</button>}
          </>
        )}
        {proposedByMe && <button className="btn btn-outline bb-btn" disabled={!!busy} onClick={() => act("approve/cancel", {}, "Recommendation taken back")}>Take it back</button>}
      </div>

      {deciding && !mayConfirm && <Note tone="amber">It was sent back once, so only {sentBack!.byName} or a platform admin can approve it.</Note>}
      {sentBack && !approval && <Note tone="amber"><strong>Sent back by {sentBack.byName}</strong> on {dayTime(sentBack.at)}: {sentBack.reason}</Note>}
      {reviewing && !mine && !approval && <Note tone="plain">{app.review.assignedName} is reviewing this application.</Note>}
      {mine && !approval && left > 0 && <Note tone="amber">You can {two ? "recommend approval" : "approve"} once all {inWords(lines.length)} checks pass. {left} {left === 1 ? "is" : "are"} left.{two ? " A different person then decides." : ""}</Note>}
      {(mine || deciding) && others.length > 0 && <Note tone="red">{others.map((b) => b.message).join(". ")}.</Note>}
      {app.reviewFlags.map((f, i) => (
        <Note key={i} tone="amber"><strong>{FLAG_LABEL[f.code] || f.code}.</strong> {f.related ? `${f.related.organizationName || "Another organization"}, ${f.related.branchName} (${f.related.address}), ${f.related.status}.` : f.detail}</Note>
      ))}
      {app.status === "changes_requested" && (
        <Card title="Waiting for the bank's changes">
          <ul style={{ margin: 0, paddingInlineStart: 18, fontSize: 14, lineHeight: 1.6 }}>{app.review.corrections.map((c) => <li key={`${c.section}.${c.field}`}><strong>{SECTION_LABEL[c.section]}: {FIELD_LABEL[c.field] || c.field}.</strong> {c.reason}</li>)}</ul>
          {app.review.correctionMessage && <div className="bb-small">Message: {app.review.correctionMessage}</div>}
        </Card>
      )}
      {app.status === "rejected" && (
        <Card title="Rejected">
          <div style={{ fontSize: 14 }}>{app.review.rejection.reasons.map((r) => config.rejectionReasons.find((x) => x.key === r)?.label || r).join(" ")}</div>
          <div className="bb-small">Note to the bank: {app.review.rejection.note}</div>
          <div className="bb-small">By {app.review.decidedByName}, {dayTime(app.review.decidedAt)}</div>
        </Card>
      )}
      {app.status === "approved" && org && (
        <Card title={org.status === "suspended" ? "Suspended" : "Approved"} actions={
          <div className="row" style={{ gap: 8 }}>
            <Link className="btn btn-outline btn-sm" to={`/blood-banks/organizations/${org.id}`}>See the bank</Link>
            {org.status === "suspended" && org.suspension.code === "owner_left"
              ? <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => setModal("transfer")}>Start ownership transfer</button>
              : <StandingActions applicationId={app.id} status={org.status} suspension={org.suspension} name={name} collections revision={app.revision} onDone={(a) => (a?.review ? setApp(a) : load.reload())} />}
          </div>
        }>
          <div style={{ fontSize: 14, lineHeight: 1.5 }}>
            {org.status === "suspended"
              ? <>Since {dayTime(org.suspension.at)}{org.suspension.code === "licence_expired" ? ", because the licence expired. It ends when a renewal is approved" : org.suspension.code === "owner_left" ? ", because the owner's account is no longer active" : ""}: {org.suspension.reason}</>
              : <>By {app.review.decidedByName}, {dayTime(app.review.decidedAt)}.{org.standing === "licence_expired" ? " The licence of every branch has expired, so it is hidden and takes no requests. This is not a suspension: it ends when a renewal is approved." : org.standing === "paused" ? " Every branch is paused, so it takes no requests." : ""}</>}
          </div>
        </Card>
      )}

      <div className="bb-cols">
        <div className="main">
          {deciding ? (
            <Card title="Confirm these yourself">
              <div>
                {second.map((c) => (
                  <div key={c.key} className="bb-line">
                    <label className="top" style={{ cursor: "pointer", alignItems: "flex-start" }}>
                      <input type="checkbox" checked={!!seen[c.key]} disabled={!mayConfirm} onChange={(e) => setSeen((x) => ({ ...x, [c.key]: e.target.checked }))} />
                      <span className="what"><strong>{c.title}</strong><span style={{ fontSize: 15 }}>{c.text}</span></span>
                    </label>
                  </div>
                ))}
              </div>
            </Card>
          ) : (
            <Card title="Checks">
              <div>
                {lines.map((l) => (
                  <div key={l.key} className="bb-line">
                    <button type="button" className="top" aria-expanded={shown === l.key} onClick={() => setShown((x) => (x === l.key ? "" : l.key))}>
                      <span className="what"><strong>{l.label}</strong><span>{l.text}</span></span>
                      <span className={`badge ${PILL[l.state].cls}`}>{PILL[l.state].label}</span>
                    </button>
                    {shown === l.key && (
                      <div className="open">
                        {facts[l.key]?.length > 0 && <KV rows={facts[l.key]} />}
                        {l.key === "video" && mine && video.status !== "passed" && (
                          <div className="row" style={{ gap: 8 }}>
                            <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => setModal("schedule")}>{video.status === "not_scheduled" ? "Book the call" : "Book another time"}</button>
                            {video.status === "scheduled" && <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => setModal("outcome")}>Record the result</button>}
                          </div>
                        )}
                        {l.checks.length > 0 && (
                          <div>
                            {config.checks.filter((c) => l.checks.includes(c.key)).map((c) => (
                              <CheckRow key={c.key} def={c} value={app.review.checks[c.key] || {}} methods={methods} editable={mine} busy={busy === `check:${c.key}`}
                                onSave={(body) => run(`check:${c.key}`, () => adminApi.orgAppCheck(app.id, c.key, { revision: app.revision, ...body }))} />
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {reviewing && !approval && (mine || admin?.role === "platform_admin") && (
                <button className="bb-open" style={{ alignSelf: "flex-start" }} disabled={!!busy} onClick={async () => { if (await confirm({ title: "Give this application back?", message: "Anyone can then review it. The checks stay as they are.", confirmLabel: "Give it back" })) act("release", {}, "Given back"); }}>Give it back to the queue</button>
              )}
            </Card>
          )}
          <Answers app={app} />
        </div>
        <div className="side">
          {deciding && (
            <>
              <Card title="First review">
                {lines.map((l) => <div key={l.key} className="row"><span style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>{l.label}</span><span className={`badge ${PILL[l.state].cls}`}>{PILL[l.state].label}</span></div>)}
              </Card>
              <Card title="If you do not agree">
                <div className="muted" style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.4 }}>Send it back with a reason. The bank stays hidden. If you still disagree, a platform admin who did not review it decides.</div>
              </Card>
            </>
          )}
          <Documents app={app} onOpen={openDoc} />
          <History app={app} config={config} />
        </div>
      </div>

      <SendBackModal open={modal === "sendBack"} busy={busy === "approve/send-back"} onClose={() => setModal("")}
        onSubmit={async (reason) => { if (await act("approve/send-back", { reason }, "Sent back to the reviewer")) setModal(""); }} />
      <CorrectionsModal open={modal === "corrections"} newForm config={config} busy={busy === "corrections"} onClose={() => setModal("")}
        onSubmit={async (items, message) => { if (await act("corrections", { items, message }, "Sent to the bank")) setModal(""); }} />
      <RejectModal open={modal === "reject"} config={config} busy={busy === "reject"} onClose={() => setModal("")}
        onSubmit={async (reasons, note) => { if (await act("reject", { reasons, note }, "Application rejected")) setModal(""); }} />
      <ScheduleModal authority={app.licence.authority?.code} open={modal === "schedule"} config={config} video={app.review.video} problem={problem} busy={busy === "video"} onClose={() => setModal("")}
        onSubmit={async (body) => { if (await act("video", body, "Call booked. The bank was told")) setModal(""); }} />
      <OutcomeModal open={modal === "outcome"} config={config} video={app.review.video} problem={problem} onReschedule={() => setModal("schedule")} busy={busy === "video/outcome"} onClose={() => setModal("")}
        onSubmit={async (body) => { if (await act("video/outcome", body, "Result recorded")) setModal(""); }} />
      {org && <TransferModal open={modal === "transfer"} busy={busy === "transfer"} onClose={() => setModal("")}
        onSubmit={async (body) => { if (await run("transfer", () => adminApi.startOwnershipTransfer(org.id, body), "Transfer started. The new owner was told")) setModal(""); }} />}
    </div>
  );
}
