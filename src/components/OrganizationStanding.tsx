import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";
import { Field } from "../ui/kit";
import { Modal, useConfirm, useToast } from "../ui/overlays";
import { errMsg } from "../ui/format";

// Where a verified organization stands, and the two actions on it. Used on the application
// page and on every oversight page. The server checks the permission and every rule again.

export type Suspension = { reason: string; code: string; at: string | null; by?: string | null; stopCollections?: boolean };

const STANDING: Record<string, { label: string; cls: string }> = {
  active: { label: "Verified", cls: "badge-success" },
  paused: { label: "Paused", cls: "badge-amber" },
  licence_expired: { label: "Licence expired", cls: "badge-amber" },
  suspended: { label: "Suspended", cls: "badge-coral" },
};
/** The badge of an approved organization, or null before it was approved. */
export const standingBadge = (standing?: string | null, status?: string | null) =>
  STANDING[standing || (status === "verified" ? "active" : status || "")] || null;

export function StandingBadge({ standing, status }: { standing?: string | null; status?: string | null }) {
  const s = standingBadge(standing, status);
  return s ? <span className={`badge ${s.cls}`}>{s.label}</span> : null;
}

/** Asks for a reason, and for a blood bank whether blood already held may still be collected. */
export function StopModal({ open, title, message, confirmLabel, collections, busy, onClose, onSubmit }: {
  open: boolean; title: string; message: string; confirmLabel: string; collections: boolean; busy: boolean;
  onClose: () => void; onSubmit: (body: { reason: string; stopCollections?: boolean }) => void;
}) {
  const [reason, setReason] = useState("");
  const [stop, setStop] = useState(false);
  useEffect(() => { if (open) { setReason(""); setStop(false); } }, [open]);
  const ready = reason.trim().length >= 10;
  return (
    <Modal open={open} title={title} onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button className="btn btn-danger-solid" disabled={!ready || busy} onClick={() => onSubmit({ reason: reason.trim(), ...(collections ? { stopCollections: stop } : {}) })}>{busy ? "Saving…" : confirmLabel}</button></>}>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{message}</p>
      <div style={{ display: "grid", gap: 12 }}>
        <Field label="Reason (shown to the owner)" hint="At least 10 characters."><textarea className="textarea" rows={3} maxLength={500} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        {collections && (
          <div>
            <label className="row" style={{ gap: 8, fontSize: 13.5, cursor: "pointer" }}><input type="checkbox" checked={stop} onChange={(e) => setStop(e.target.checked)} />Also stop collection of blood already held</label>
            <div className="faint" style={{ fontSize: 12, marginTop: 3 }}>Only for a safety problem. Those requests end and people are told to look elsewhere. Without this, people who were told to come can still collect.</div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Suspend or reinstate. Shows nothing without the permission, or when neither is possible. */
export function StandingActions({ applicationId, status, suspension, name, collections, revision, onDone }: {
  applicationId: string; status: string; suspension: Suspension | null; name: string; collections: boolean; revision?: number; onDone: (application: any) => void;
}) {
  const { admin, hasPermission } = useAdminAuth();
  const { confirm } = useConfirm();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!hasPermission("suspend_organizations")) return null;

  const send = async (action: "suspend" | "reinstate", body: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      const r = await adminApi.orgAppAction(applicationId, action, { ...(revision === undefined ? {} : { revision }), ...body });
      toast.success(done);
      setOpen(false);
      onDone(r.data.application);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  if (status === "verified") {
    return (
      <>
        <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => setOpen(true)}>Suspend</button>
        <StopModal open={open} title={`Suspend ${name}?`} message="It is hidden and takes no new requests from now on. The owner is told." confirmLabel="Suspend" collections={collections} busy={busy}
          onClose={() => setOpen(false)} onSubmit={(body) => send("suspend", body, "Suspended")} />
      </>
    );
  }
  // Without an owner it comes back only through an ownership transfer.
  if (status !== "suspended" || suspension?.code === "owner_left") return null;
  if (suspension?.code === "admin" && suspension.by && String(suspension.by) === String(admin?.id)) {
    return <span className="muted" style={{ fontSize: 13 }}>You suspended it, so a colleague has to reinstate it.</span>;
  }
  return (
    <button className="btn btn-primary btn-sm" disabled={busy} onClick={async () => {
      if (await confirm({ title: `Reinstate ${name}?`, message: "It becomes verified again and can take requests. The licence must still be valid.", confirmLabel: "Reinstate" })) send("reinstate", {}, "Reinstated");
    }}>Reinstate</button>
  );
}

/** What an oversight page offers for its organization, by permission. */
export function OversightActions({ org, collections, onDone }: {
  org: { applicationId: string; name: string; status: string; suspension: Suspension | null }; collections: boolean; onDone: () => void;
}) {
  const { hasPermission } = useAdminAuth();
  return (
    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
      {hasPermission("approve_verification") && <Link className="btn btn-outline btn-sm" to={`${collections ? "/blood-banks/applications" : "/organization-applications"}/${org.applicationId}`}>Open application</Link>}
      <StandingActions applicationId={org.applicationId} status={org.status} suspension={org.suspension} name={org.name} collections={collections} onDone={onDone} />
    </div>
  );
}

/** A link to a request, or plain text for someone who may not open it. */
export function RequestLink({ id, children }: { id: string; children: React.ReactNode }) {
  const { hasPermission } = useAdminAuth();
  return hasPermission("approve_verification") ? <Link to={`/organization-requests/${id}`}>{children}</Link> : <>{children}</>;
}
