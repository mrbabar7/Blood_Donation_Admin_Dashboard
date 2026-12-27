import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import Icon from "../ui/Icon";
import { Field, PageHeader, SkeletonRows, useLoad } from "../ui/kit";
import { Modal, useConfirm, useToast } from "../ui/overlays";
import { errMsg, fmtDate, timeAgo } from "../ui/format";
import { LICENCE_KIND_LABEL, doctorText, serviceRows } from "./bloodBankForm";
import { SendBackModal } from "../components/applicationReview";
import { REQUEST_STATUS, REQUEST_TYPE_LABEL } from "./OrganizationRequests";

type FileRow = { id: string; kind: string; status: string; mimeType: string; bytes: number; originalName: string; uploadedAt: string };
type Req = {
  id: string; type: "licence_renewal" | "ownership_transfer" | "new_branch"; status: string; revision: number;
  organization: { id: string; type?: string; name: string; legalName: string; status: string; suspension: { reason: string; code: string; at: string | null }; applicationId: string } | null;
  branch: { id: string; name: string; city: string; licence: { number: string; issueDate: string; expiryDate: string; authorityName: string } } | null;
  requestedBy: { name: string; email: string; phone: string } | null; requestedByAdminName: string;
  currentOwner: { name: string; email: string; phone: string } | null;
  target: { id: string; name: string; email: string; phone: string; isVerified: boolean; isBanned: boolean } | null;
  data: Record<string, any>; files: FileRow[]; missingFiles: { kind: string; label: string }[];
  review: { approval?: { requestedBy: string | null; requestedByName: string; requestedAt: string | null }; decidedAt: string | null; decidedByName: string; note: string; checks: Record<string, any>;
    sentBack?: { by: string | null; byName: string; at: string | null; reason: string } };
  twoPersonApproval: boolean; videoRequired?: boolean; identityErasedAt?: string | null;
  flags: { code: string; detail: string; related: { branchName: string; address: string; organizationName: string; status: string } | null }[];
  history: { type: string; actorType: string; actorName: string; at: string; data: Record<string, any> }[];
  submittedAt: string | null; createdAt: string;
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hhmm = (m?: number | null) => (m == null ? "" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
const FLAG_LABEL: Record<string, string> = {
  SAME_ADDRESS: "Same address as another organization's branch",
  NEARBY_BRANCH: "Another organization's branch within 25 m",
};
const FILE_LABEL: Record<string, string> = {
  licence: "Licence copy", cnic_front: "New owner's CNIC (front)", cnic_back: "New owner's CNIC (back)", ownership_document: "Signed ownership document",
};
const PES_METHODS = [
  { key: "pes_phone", label: "Phone call to Rescue 1122" }, { key: "pes_letter", label: "Letter from Rescue 1122" }, { key: "pes_office_visit", label: "Rescue 1122 office visit" },
];
const PHC_METHODS = [
  { key: "phc_portal", label: "PHC online licence check" }, { key: "phc_phone", label: "Phone call to PHC" },
  { key: "phc_letter", label: "Letter from PHC" }, { key: "phc_office_visit", label: "PHC office visit" },
];
const METHODS = [
  { key: "pbta_website", label: "PBTA website" }, { key: "pbta_phone", label: "Phone call to PBTA" },
  { key: "pbta_letter", label: "Letter from PBTA" }, { key: "pbta_office_visit", label: "PBTA office visit" },
];
const VIDEO_METHODS = [
  { key: "google_meet", label: "Google Meet" }, { key: "whatsapp_video", label: "WhatsApp video call" }, { key: "zoom", label: "Zoom" },
  { key: "microsoft_teams", label: "Microsoft Teams" }, { key: "other", label: "Other video call" },
];
const EVENT: Record<string, string> = {
  approval_sent_back: "Approval sent back",
  started: "Started", file_uploaded: "Document uploaded", submitted: "Sent for review", accepted: "Accepted by the new owner", declined: "Declined by the new owner",
  cancelled: "Cancelled", approval_proposed: "Approval proposed", approval_withdrawn: "Proposal withdrawn", approved: "Approved", rejected: "Rejected", document_viewed: "Document opened",
};

function KV({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "180px 1fr", gap: "6px 12px", fontSize: 13.5 }}>
      {rows.map(([k, v]) => <React.Fragment key={k}><div className="muted">{k}</div><div>{v || <span className="faint">Not given</span>}</div></React.Fragment>)}
    </div>
  );
}

export default function OrganizationRequest() {
  const { id = "" } = useParams();
  const { admin } = useAdminAuth();
  const toast = useToast();
  const { confirm } = useConfirm();
  const load = useLoad<{ request: Req }>(() => adminApi.orgRequest(id).then((r) => r.data), [id]);
  const [req, setReq] = useState<Req | null>(null);
  const [busy, setBusy] = useState("");
  const [modal, setModal] = useState<"" | "approve" | "reject" | "sendBack">("");
  useEffect(() => { if (load.data) setReq(load.data.request); }, [load.data]);

  if (load.error) return <div className="card"><strong>Couldn't load this request.</strong> <span className="muted">{load.error}</span></div>;
  if (!req) return <div className="card"><SkeletonRows rows={6} cols={2} /></div>;

  const run = async (label: string, action: "approve" | "reject" | "approve/cancel" | "approve/send-back", body: Record<string, unknown>, done: string) => {
    setBusy(label);
    try {
      const r = await adminApi.orgRequestAction(req.id, action, { revision: req.revision, ...body });
      setReq(r.data.request);
      toast.success(done);
      return true;
    } catch (e: any) {
      toast.error(errMsg(e));
      if (e?.response?.data?.code === "STALE") load.reload();
      return false;
    } finally { setBusy(""); }
  };
  const openFile = async (f: FileRow) => {
    const w = window.open("", "_blank");
    try {
      const r = await adminApi.orgRequestFileLink(req.id, f.id);
      if (w) { w.opener = null; w.location.href = r.data.link.url; } else window.location.href = r.data.link.url;
    } catch (e) { w?.close(); toast.error(errMsg(e)); }
  };

  const st = REQUEST_STATUS[req.status] || { label: req.status, cls: "badge-muted" };
  const approval = req.review.approval && req.review.approval.requestedBy ? req.review.approval : null;
  const proposedByMe = !!approval && String(approval.requestedBy) === String(admin?.id);
  const open = req.status === "submitted";
  const sentBack = req.review.sentBack && req.review.sentBack.by ? req.review.sentBack : null;
  // Once sent back, only the person who did that or a platform admin can confirm.
  const mayConfirm = !approval || !sentBack || String(sentBack.by) === String(admin?.id) || admin?.role === "platform_admin";
  const video = req.review.checks?.video;
  const transfer = req.type === "ownership_transfer";
  const current = req.files.filter((f) => f.status === "current");

  return (
    <div>
      <div style={{ marginBottom: 8 }}><Link to="/organization-requests" className="muted" style={{ fontSize: 13 }}>← Organization requests</Link></div>
      <PageHeader
        title={`${REQUEST_TYPE_LABEL[req.type]}: ${req.organization?.name || ""}`}
        subtitle={`Started by ${req.requestedByAdminName ? `${req.requestedByAdminName} (platform)` : req.requestedBy?.name || ""} · ${fmtDate(req.createdAt, true)}`}
        actions={<span className={`badge ${st.cls}`}>{st.label}</span>}
      />

      {open && approval && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}><Icon name="shield" size={16} />
            <div style={{ flex: 1, fontSize: 13.5 }}><strong>Approval proposed by {approval.requestedByName}</strong> {fmtDate(approval.requestedAt, true)}. A different admin must confirm it.</div>
            {!proposedByMe && <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => setModal("sendBack")}>Send back</button>}
            {(proposedByMe || admin?.role === "platform_admin") && <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => run("cancel", "approve/cancel", {}, "Proposal withdrawn")}>Withdraw proposal</button>}
          </div>
        </div>
      )}

      {open && sentBack && (
        <div className="card" style={{ marginBottom: 14, borderColor: "var(--amber, #d97706)" }}>
          <div className="row" style={{ gap: 8, alignItems: "flex-start" }}><Icon name="alert" size={16} />
            <div style={{ fontSize: 13.5 }}><strong>Sent back by {sentBack.byName}</strong> {fmtDate(sentBack.at, true)}: {sentBack.reason}</div>
          </div>
        </div>
      )}

      <div className="grid grid-stack" style={{ gridTemplateColumns: "minmax(0, 1.25fr) minmax(0, 1fr)", gap: 14, alignItems: "start" }}>
        <div>
          <div className="card" style={{ marginBottom: 14 }}>
            <h3 style={{ marginTop: 0 }}>Organization</h3>
            <KV rows={[
              ["Name", req.organization ? <Link to={`/organization-applications/${req.organization.applicationId}`}>{req.organization.name}</Link> : ""],
              ["Status", req.organization ? <>{req.organization.status}{req.organization.status === "suspended" ? ` (${req.organization.suspension.reason})` : ""}</> : ""],
              ["Current owner", req.currentOwner ? `${req.currentOwner.name} · ${req.currentOwner.email || req.currentOwner.phone}` : "None (owner left)"],
            ]} />
          </div>
          {req.type === "licence_renewal" && req.branch && (
            <div className="card" style={{ marginBottom: 14 }}>
              <h3 style={{ marginTop: 0 }}>Licence</h3>
              <KV rows={[
                ["Branch", `${req.branch.name}, ${req.branch.city}`],
                ["Current licence", `${req.branch.licence.number}, expires ${fmtDate(req.branch.licence.expiryDate)}`],
                ["Renewed number", <span className="num">{req.data.number}</span>],
                ["Issue date", fmtDate(req.data.issueDate)],
                ["New expiry date", fmtDate(req.data.expiryDate)],
                ["Issued by", req.branch.licence.authorityName],
                ...(req.data.kind ? [["Kind", LICENCE_KIND_LABEL[req.data.kind] || req.data.kind]] as [string, React.ReactNode][] : []),
                ...(doctorText(req.data.doctor) ? [["New responsible doctor", doctorText(req.data.doctor)]] as [string, React.ReactNode][] : []),
              ]} />
            </div>
          )}
          {req.type === "new_branch" && req.data.branch && (
            <>
              {(req.flags || []).length > 0 && (
                <div className="card" style={{ marginBottom: 14, borderColor: "var(--amber, #d97706)" }}>
                  <h3 style={{ marginTop: 0 }}>Check before approving</h3>
                  {req.flags.map((f, i) => (
                    <div key={i} className="row" style={{ gap: 8, fontSize: 13.5, padding: "4px 0" }}><Icon name="alert" size={15} />
                      <div><strong>{FLAG_LABEL[f.code] || f.code}.</strong> {f.related ? `${f.related.organizationName}, ${f.related.branchName} (${f.related.address}), ${f.related.status}.` : f.detail}</div>
                    </div>
                  ))}
                </div>
              )}
              <div className="card" style={{ marginBottom: 14 }}>
                <h3 style={{ marginTop: 0 }}>New branch</h3>
                <KV rows={[
                  ["Name", req.data.branch.name],
                  ["Phone", req.data.branch.phone],
                  ["Address", [req.data.branch.fullAddress, req.data.branch.city, req.data.branch.province].filter(Boolean).join(", ")],
                  ["Map pin", req.data.branch.location ? <a href={`https://www.google.com/maps?q=${req.data.branch.location.latitude},${req.data.branch.location.longitude}`} target="_blank" rel="noreferrer">{req.data.branch.location.latitude}, {req.data.branch.location.longitude} <Icon name="external" size={12} /></a> : ""],
                  ["Hours", req.data.branch.open24h ? "Open 24 hours" : `${hhmm(req.data.branch.openMinutes)} to ${hhmm(req.data.branch.closeMinutes)}`],
                  ["Days", DAYS.filter((x) => (req.data.branch.operatingDays || []).includes(x)).join(", ")],
                ]} />
              </div>
              <div className="card" style={{ marginBottom: 14 }}>
                <h3 style={{ marginTop: 0 }}>Licence</h3>
                <KV rows={[
                  ["Number", <span className="num">{req.data.licence?.number}</span>],
                  ["Issue date", fmtDate(req.data.licence?.issueDate)],
                  ["Expiry date", fmtDate(req.data.licence?.expiryDate)],
                  ...(req.data.services ? [["Kind", LICENCE_KIND_LABEL[req.data.licence?.kind] || ""], ["Responsible doctor", doctorText(req.data.doctor)]] as [string, React.ReactNode][] : []),
                ]} />
              </div>
              {req.data.services && (
                <div className="card" style={{ marginBottom: 14 }}>
                  <h3 style={{ marginTop: 0 }}>Services</h3>
                  <KV rows={serviceRows(req.data.services)} />
                </div>
              )}
            </>
          )}
          {transfer && (
            <div className="card" style={{ marginBottom: 14 }}>
              <h3 style={{ marginTop: 0 }}>New owner</h3>
              <KV rows={[
                ["Account", req.target ? <>{req.target.name} · {req.target.email || req.target.phone} {!req.target.isVerified && <span className="badge badge-coral">Not verified</span>} {req.target.isBanned && <span className="badge badge-coral">Banned</span>}</> : ""],
                ["Name on CNIC", req.data.newOwner?.fullName],
                ["CNIC", req.data.newOwner?.cnic ? <span className="num">{req.data.newOwner.cnic}</span> : ""],
                ["Designation", req.data.newOwner?.designation],
                ["Former owner", req.data.formerOwnerStays ? "Stays on as a manager" : "Leaves the organization"],
                ["Note", req.data.note],
              ]} />
            </div>
          )}
          <div className="card" style={{ marginBottom: 14 }}>
            <h3 style={{ marginTop: 0 }}>Documents</h3>
            <div className="muted" style={{ fontSize: 12.5, marginBottom: 8 }}><Icon name="lock" size={13} /> Links work for 2 minutes on the device that opens them first. Every opening is recorded.</div>
            {req.identityErasedAt && <div className="faint" style={{ fontSize: 12.5 }}>The CNIC pictures were deleted {fmtDate(req.identityErasedAt)}, to protect the person's identity.</div>}
            {current.length === 0 && !req.identityErasedAt && <div className="faint" style={{ fontSize: 13 }}>No documents yet.</div>}
            {current.map((f) => (
              <div key={f.id} className="row" style={{ padding: "8px 0", borderTop: "1px solid var(--border)" }}>
                <Icon name="file" size={16} />
                <div style={{ flex: 1 }}><strong style={{ fontSize: 13.5 }}>{FILE_LABEL[f.kind] || f.kind}</strong><div className="faint" style={{ fontSize: 12 }}>{f.originalName} · {fmtDate(f.uploadedAt)}</div></div>
                <button className="btn btn-outline btn-sm" onClick={() => openFile(f)}><Icon name="eye" size={14} />Open</button>
              </div>
            ))}
            {req.missingFiles.length > 0 && !req.identityErasedAt && <div className="faint" style={{ fontSize: 12.5, marginTop: 8 }}>Still missing: {req.missingFiles.map((m) => m.label).join(", ")}</div>}
          </div>
        </div>
        <div>
          {open && (
            <div className="card" style={{ marginBottom: 14 }}>
              <h3 style={{ marginTop: 0 }}>Decision</h3>
              <div style={{ display: "grid", gap: 8 }}>
                <button className="btn btn-primary" disabled={!!busy || proposedByMe || !mayConfirm} onClick={() => setModal("approve")}>
                  <Icon name="check" size={15} />{transfer && req.twoPersonApproval ? (approval ? (proposedByMe ? "Waiting for a second admin" : "Confirm approval") : "Propose approval") : "Approve"}
                </button>
                {!mayConfirm && !proposedByMe && <div className="muted" style={{ fontSize: 13 }}>Only {sentBack?.byName} or a platform admin can confirm it.</div>}
                <button className="btn btn-danger" disabled={!!busy} onClick={() => setModal("reject")}><Icon name="ban" size={15} />Reject</button>
              </div>
            </div>
          )}
          {["approved", "rejected"].includes(req.status) && (
            <div className="card" style={{ marginBottom: 14 }}>
              <h3 style={{ marginTop: 0 }}>{req.status === "approved" ? "Approved" : "Rejected"}</h3>
              <div style={{ fontSize: 13.5 }}>By {req.review.decidedByName} on {fmtDate(req.review.decidedAt, true)}{req.review.note ? `. Note: ${req.review.note}` : ""}</div>
              {video && <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>Video check by {video.byName}: call on {fmtDate(video.at, true)}, {VIDEO_METHODS.find((m) => m.key === video.method)?.label || video.method}. At the branch, original licence shown.</div>}
            </div>
          )}
          <div className="card">
            <h3 style={{ marginTop: 0 }}>History</h3>
            <div style={{ display: "grid", gap: 8 }}>
              {[...req.history].reverse().map((h, i) => (
                <div key={i} style={{ fontSize: 13 }}><strong>{EVENT[h.type] || h.type}</strong>{h.data?.kind ? ` · ${FILE_LABEL[h.data.kind] || h.data.kind}` : ""}
                  <div className="faint" style={{ fontSize: 12 }}>{h.actorName || (h.actorType === "system" ? "System" : "")} · {timeAgo(h.at)}</div></div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <SendBackModal open={modal === "sendBack"} busy={busy === "sendBack"} onClose={() => setModal("")}
        onSubmit={async (reason) => { if (await run("sendBack", "approve/send-back", { reason }, "Sent back to the reviewer")) setModal(""); }} />
      <ApproveModal open={modal === "approve"} req={req} busy={busy === "approve"} onClose={() => setModal("")}
        onSubmit={async (body) => { if (await run("approve", "approve", body, transfer && req.twoPersonApproval && !approval ? "Proposed; waiting for a second admin" : "Approved")) setModal(""); }} />
      <Modal open={modal === "reject"} title="Reject this request" onClose={() => setModal("")}
        footer={<RejectFooter busy={busy === "reject"} onCancel={() => setModal("")} onSubmit={async (note) => { if (await run("reject", "reject", { note }, "Rejected")) setModal(""); }} />}>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>The organization (and the proposed new owner) see your note.</p>
      </Modal>
    </div>
  );

  function RejectFooter({ busy: b, onCancel, onSubmit }: { busy: boolean; onCancel: () => void; onSubmit: (note: string) => void }) {
    const [note, setNote] = useState("");
    return (
      <div style={{ display: "grid", gap: 8, width: "100%" }}>
        <textarea className="textarea" rows={3} maxLength={1000} placeholder="Reason (at least 10 characters)" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
          <button className="btn btn-outline" onClick={onCancel}>Cancel</button>
          <button className="btn btn-danger-solid" disabled={b || note.trim().length < 10} onClick={() => onSubmit(note.trim())}>{b ? "Rejecting…" : "Reject"}</button>
        </div>
      </div>
    );
  }
}

function ApproveModal({ open, req, busy, onClose, onSubmit }: { open: boolean; req: Req; busy: boolean; onClose: () => void; onSubmit: (body: Record<string, unknown>) => void }) {
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const [ticked, setTicked] = useState(false);
  useEffect(() => { if (open) { setMethod(""); setReference(""); setTicked(false); } }, [open]);
  const [located, setLocated] = useState(false);
  useEffect(() => { if (open) setLocated(false); }, [open]);
  // A new blood bank branch also needs a short video call.
  const [call, setCall] = useState({ when: "", method: "", atBranch: false, originalLicence: false });
  useEffect(() => { if (open) setCall({ when: "", method: "", atBranch: false, originalLicence: false }); }, [open]);
  const branch = req.type === "new_branch";
  const video = branch && !!req.videoRequired;
  const called = !video || (!!call.when && !!call.method && call.atBranch && call.originalLicence);
  const renewal = req.type === "licence_renewal" || branch;
  const ready = renewal ? !!method && ticked && (!branch || located) && called : ticked;
  return (
    <Modal open={open} title={branch ? "Approve the new branch" : renewal ? "Approve the licence renewal" : "Approve the ownership transfer"} onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={!ready || busy} onClick={() => onSubmit(branch ? { method, reference, documentMatches: true, locationVerified: true, ...(video ? { video: { at: new Date(call.when).toISOString(), method: call.method, atBranch: true, originalLicence: true } } : {}) } : renewal ? { method, reference, documentMatches: true } : { identityVerified: true })}>{busy ? "Saving…" : "Approve"}</button></>}>
      {renewal ? (
        <div style={{ display: "grid", gap: 12 }}>
          <Field label="How was the renewed licence confirmed?">
            <select className="select" value={method} onChange={(e) => setMethod(e.target.value)}><option value="">Choose</option>{(req.organization?.type === "ambulance" ? PES_METHODS : req.organization?.type === "hospital" ? PHC_METHODS : METHODS).map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select>
          </Field>
          <Field label="Reference (optional)"><input className="input" maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
          <label className="row" style={{ gap: 8, fontSize: 13.5 }}><input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} />The uploaded copy matches the number and dates</label>
          {branch && <label className="row" style={{ gap: 8, fontSize: 13.5 }}><input type="checkbox" checked={located} onChange={(e) => setLocated(e.target.checked)} />The address and map pin match the licensed premises</label>}
          {video && (
            <div style={{ display: "grid", gap: 10, borderTop: "1px solid var(--border)", paddingTop: 12 }}>
              <strong style={{ fontSize: 13.5 }}>Short video call at the branch</strong>
              <Field label="When was the call?" hint="Your local time, in the last 60 days."><input className="input" type="datetime-local" value={call.when} onChange={(e) => setCall((c) => ({ ...c, when: e.target.value }))} /></Field>
              <Field label="How?"><select className="select" value={call.method} onChange={(e) => setCall((c) => ({ ...c, method: e.target.value }))}><option value="">Choose</option>{VIDEO_METHODS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select></Field>
              <label className="row" style={{ gap: 8, fontSize: 13.5 }}><input type="checkbox" checked={call.atBranch} onChange={(e) => setCall((c) => ({ ...c, atBranch: e.target.checked }))} />The call was taken at the new branch</label>
              <label className="row" style={{ gap: 8, fontSize: 13.5 }}><input type="checkbox" checked={call.originalLicence} onChange={(e) => setCall((c) => ({ ...c, originalLicence: e.target.checked }))} />They showed the original licence</label>
            </div>
          )}
          <div className="faint" style={{ fontSize: 12 }}>{branch ? "The branch becomes active and gets its own public listing." : `${req.organization?.type === "ambulance" ? "An ambulance service" : req.organization?.type === "hospital" ? "A hospital" : "A blood bank"} suspended only because its licence expired becomes active again.`}</div>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          <label className="row" style={{ gap: 8, fontSize: 13.5 }}><input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} />I opened the CNIC images and they match the new owner's name and CNIC number{req.missingFiles.length === 0 && req.files.some((f) => f.kind === "ownership_document") ? ", and the ownership document is signed" : ""}</label>
          <div className="faint" style={{ fontSize: 12 }}>{req.twoPersonApproval ? "Two different admins must approve an ownership transfer." : ""}</div>
        </div>
      )}
    </Modal>
  );
}
