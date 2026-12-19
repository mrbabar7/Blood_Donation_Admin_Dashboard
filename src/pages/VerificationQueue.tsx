import React, { useMemo, useState } from "react";
import { adminApi } from "../api/admin";
import { useLiveRefresh } from "../context/useLiveRefresh";
import Icon from "../ui/Icon";
import { Empty, Field, PageHeader, SearchInput, Segmented, SkeletonRows, Stat, useLoad } from "../ui/kit";
import { Modal, useConfirm, useToast } from "../ui/overlays";
import { errMsg } from "../ui/format";

type QueueItem = { _id: string; name: string; address: string; createdAt: string; orgKind: string; directoryType: string; image?: string };
type Data = { queue: QueueItem[]; stats: { awaitingReview: number; approvedThisMonth: number } };

const KIND_ICON: Record<string, string> = { hospitals: "hospital", bloodbanks: "drop", ambulances: "truck", ngos: "heart" };
const KIND_LABEL: Record<string, string> = { hospitals: "Hospitals", bloodbanks: "Blood banks", ambulances: "Ambulances", ngos: "NGOs" };
const REASONS = ["Couldn't verify this organisation", "Incomplete or unclear details", "Duplicate listing", "Not a blood-related service"];
const daysAgo = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);

export default function VerificationQueue() {
  const toast = useToast();
  const { confirm } = useConfirm();
  const load = useLoad<Data>(() => adminApi.verificationQueue().then((r) => r.data), []);
  // New organisations (and decisions made by colleagues) appear without a manual refresh.
  useLiveRefresh("verification", load.reload);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  const [busy, setBusy] = useState("");
  const [rejecting, setRejecting] = useState<QueueItem | null>(null);
  const [reason, setReason] = useState("");

  const queue = load.data?.queue || [];
  const kinds = useMemo(() => [...new Set(queue.map((i) => i.directoryType))], [queue]);
  const shown = queue.filter((i) => (kind === "all" || i.directoryType === kind) && (!q.trim() || `${i.name} ${i.address}`.toLowerCase().includes(q.trim().toLowerCase())));
  const oldest = queue.length ? Math.max(...queue.map((i) => daysAgo(i.createdAt))) : 0;

  const approve = async (item: QueueItem) => {
    if (!(await confirm({ title: `Approve “${item.name}”?`, message: "It becomes publicly listed and shows as verified in the app.", confirmLabel: "Approve" }))) return;
    setBusy(item._id);
    try { await adminApi.approveVerification(item.directoryType, item._id); toast.success(`${item.name} approved`); load.reload(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(""); }
  };
  const reject = async () => {
    if (!rejecting) return;
    setBusy(rejecting._id);
    try { await adminApi.rejectVerification(rejecting.directoryType, rejecting._id, reason.trim()); toast.success(`${rejecting.name} rejected`); setRejecting(null); setReason(""); load.reload(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(""); }
  };

  return (
    <div>
      <PageHeader title="Verification queue" subtitle="New hospitals, blood banks, ambulance services and NGOs wait here until someone checks them. New registrations appear instantly." />

      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))", marginBottom: 16 }}>
        <Stat label="Awaiting review" value={load.data ? load.data.stats.awaitingReview : "—"} tone={load.data && load.data.stats.awaitingReview > 0 ? "warn" : undefined} />
        <Stat label="Approved this month" value={load.data ? load.data.stats.approvedThisMonth : "—"} tone="ok" />
        <Stat label="Longest wait" value={load.data ? (oldest === 0 ? "Today" : `${oldest} day${oldest === 1 ? "" : "s"}`) : "—"} tone={oldest >= 3 ? "hot" : undefined} hint={oldest >= 3 ? "Needs attention" : undefined} />
      </div>

      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Search name or address" width={300} />
        {kinds.length > 1 && <Segmented<string> value={kind} onChange={setKind} items={[{ key: "all", label: "All" }, ...kinds.map((k) => ({ key: k, label: KIND_LABEL[k] || k }))]} />}
      </div>

      {load.loading && !load.data ? <div className="card"><SkeletonRows rows={4} cols={3} /></div>
        : load.error ? <div className="card"><Empty icon="alert" title="Couldn't load the queue" hint={load.error} action={<button className="btn btn-outline" onClick={load.reload}>Try again</button>} /></div>
        : shown.length === 0 ? <div className="card"><Empty icon="shieldcheck" title={queue.length === 0 ? "Nothing waiting for review" : "No matches"} hint={queue.length === 0 ? "You're all caught up. New registrations will appear here the moment they arrive." : "Try clearing the search or filter."} /></div>
        : (
          <div style={{ display: "grid", gap: 12 }}>
            {shown.map((item) => {
              const d = daysAgo(item.createdAt);
              return (
                <div key={item._id} className="card hover row" style={{ gap: 16, alignItems: "center", flexWrap: "wrap" }}>
                  {item.image ? <img src={item.image} alt="" loading="lazy" decoding="async" style={{ width: 56, height: 56, borderRadius: 14, objectFit: "cover", flex: "none" }} />
                    : <span style={{ width: 56, height: 56, borderRadius: 14, background: "var(--surface-alt)", border: "1px solid var(--border)", color: "var(--text-faint)", display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Icon name={KIND_ICON[item.directoryType] || "building"} size={24} /></span>}
                  <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}><strong style={{ fontSize: 15.5 }}>{item.name}</strong><span className="badge badge-amber">Pending</span><span className="badge badge-muted" style={{ textTransform: "none" }}>{item.orgKind}</span></div>
                    <div className="muted truncate" style={{ fontSize: 13, marginTop: 3 }}>{item.address || "No address given"}</div>
                    <div style={{ fontSize: 12, marginTop: 3, color: d >= 3 ? "var(--crimson)" : "var(--text-faint)", fontWeight: d >= 3 ? 600 : 400 }}>Submitted {d === 0 ? "today" : `${d} day${d === 1 ? "" : "s"} ago`}{d >= 3 ? " · waiting a while" : ""}</div>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <button className="btn btn-outline" disabled={busy === item._id} onClick={() => { setRejecting(item); setReason(""); }}><Icon name="ban" size={15} />Reject</button>
                    <button className="btn btn-primary" disabled={busy === item._id} onClick={() => approve(item)}><Icon name="check" size={15} />{busy === item._id ? "Working…" : "Approve"}</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

      <Modal open={!!rejecting} title={`Reject “${rejecting?.name ?? ""}”`} onClose={() => setRejecting(null)}
        footer={<><button className="btn btn-outline" onClick={() => setRejecting(null)}>Cancel</button><button className="btn btn-danger-solid" disabled={!!busy} onClick={reject}>{busy ? "Rejecting…" : "Reject"}</button></>}>
        <div style={{ display: "grid", gap: 12 }}>
          <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>{REASONS.map((r) => <button key={r} className="btn btn-outline btn-sm" onClick={() => setReason(r)}>{r}</button>)}</div>
          <Field label="Reason (optional)" hint="Kept in the audit log."><textarea className="textarea" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}
