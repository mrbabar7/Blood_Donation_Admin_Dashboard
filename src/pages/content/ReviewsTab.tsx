import React, { useEffect, useState } from "react";
import { adminApi } from "../../api/admin";
import { useAdminAuth } from "../../context/AdminAuthContext";
import { useLiveRefresh } from "../../context/useLiveRefresh";
import { Empty, Field, Pager, SearchInput, SkeletonRows, Stat, Switch, Tabs, useDebounced, useLoad } from "../../ui/kit";
import { Modal, useConfirm, useToast } from "../../ui/overlays";
import Icon from "../../ui/Icon";
import { errMsg, timeAgo } from "../../ui/format";
import ExportButton from "../../ui/ExportButton";

const Stars = ({ n }: { n: number }) => (
  <span style={{ color: "var(--amber)", display: "inline-flex" }} aria-label={`${n} out of 5`}>
    {[1, 2, 3, 4, 5].map((i) => <Icon key={i} name="star" size={14} style={{ fill: i <= n ? "currentColor" : "none", color: i <= n ? "var(--amber)" : "var(--border-strong)" }} />)}
  </span>
);

type Review = {
  _id: string; name: string; city?: string; role: string; rating: number; comment: string; isPublished: boolean;
  status: "pending" | "approved" | "rejected"; rejectionReason?: string; createdAt: string;
  adminReply?: { text: string; byName: string; repliedAt: string | null }; hasReply: boolean; editedByAdmin?: boolean; originalComment?: string;
};
type StatusKey = "all" | "pending" | "published" | "hidden" | "rejected";
const REASONS = ["Contains personal contact details", "Inappropriate or abusive language", "Spam or advertising", "Not about the app or service"];

const badgeFor = (r: Review) => r.status === "pending" ? <span className="badge badge-amber">Waiting for approval</span>
  : r.status === "rejected" ? <span className="badge badge-coral">Rejected</span>
  : r.isPublished ? <span className="badge badge-teal">Published</span> : <span className="badge badge-muted">Hidden</span>;

export default function ReviewsTab({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const { confirm } = useConfirm();
  const { hasPermission } = useAdminAuth();
  const [status, setStatus] = useState<StatusKey>("all");
  const [rating, setRating] = useState("");
  const [replied, setReplied] = useState("");
  const [sort, setSort] = useState("newest");
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 350);
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<string[]>([]);
  useEffect(() => { setPage(1); setSel([]); }, [status, rating, replied, sort, dq]);

  const list = useLoad<any>(() => adminApi.listReviews({ status, rating: rating ? Number(rating) : undefined, replied: replied || undefined, sort, q: dq || undefined, page, limit: 12 }).then((r) => r.data), [status, rating, replied, sort, dq, page]);
  useLiveRefresh("reviews", () => { list.reload(); onChanged(); });
  const d = list.data;
  const reviews: Review[] = d?.reviews || [];
  const sum = d?.summary;
  const after = () => { list.reload(); onChanged(); };

  // Approval switch (lives in platform settings; only people who may edit settings can flip it).
  const settings = useLoad<any>(() => adminApi.getSettings().then((r) => r.data.settings), []);
  const canSettings = hasPermission("edit_settings");
  const setSetting = async (patch: Record<string, any>) => { try { await adminApi.updateSettings(patch); settings.reload(); toast.success("Saved"); } catch (e) { toast.error(errMsg(e)); } };

  const [editing, setEditing] = useState<Review | null>(null);
  const [replying, setReplying] = useState<Review | null>(null);
  const [rejecting, setRejecting] = useState<Review[] | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<any>, ok: string) => { setBusy(true); try { await fn(); toast.success(ok); setSel([]); after(); return true; } catch (e) { toast.error(errMsg(e)); return false; } finally { setBusy(false); } };

  const approve = (r: Review) => run(() => adminApi.approveReview(r._id), "Approved — the customer was told");
  const toggle = (r: Review) => run(() => adminApi.setReviewPublished(r._id, !r.isPublished), r.isPublished ? "Review hidden" : "Review published");
  const del = async (r: Review) => { if (await confirm({ title: "Delete this review?", message: "This can't be undone. Hiding it keeps it on file instead.", confirmLabel: "Delete", danger: true })) run(() => adminApi.deleteReview(r._id), "Review deleted"); };
  const bulk = async (action: string) => {
    if (action === "reject") { setRejecting(reviews.filter((r) => sel.includes(r._id))); return; }
    if (action === "delete" && !(await confirm({ title: `Delete ${sel.length} review${sel.length > 1 ? "s" : ""}?`, message: "This can't be undone.", confirmLabel: "Delete", danger: true }))) return;
    run(() => adminApi.bulkReviews(sel, action), `Done (${sel.length})`);
  };
  const allOnPage = reviews.length > 0 && reviews.every((r) => sel.includes(r._id));

  return (
    <div>
      <div className="grid grid-stack" style={{ gridTemplateColumns: "repeat(5, minmax(0,1fr))", marginBottom: 14 }}>
        <Stat label="Total reviews" value={sum ? sum.total : "—"} />
        <Stat label="Average rating" value={sum && sum.average !== null ? `${sum.average} / 5` : "—"} />
        <Stat label="Waiting for approval" value={sum ? sum.pending : "—"} tone={sum && sum.pending > 0 ? "warn" : undefined} />
        <Stat label="Replied to" value={sum ? `${sum.replied}` : "—"} hint={sum && sum.total ? `${Math.round((sum.replied / sum.total) * 100)}% of reviews` : undefined} />
        <Stat label="Hidden / rejected" value={sum ? `${sum.hidden} / ${sum.rejected}` : "—"} />
      </div>

      <div className="card" style={{ marginBottom: 14, display: "grid", gap: 12 }}>
        <div className="row" style={{ flexWrap: "wrap", gap: 18 }}>
          <div className="row" style={{ flex: "1 1 320px" }}><Switch checked={!!settings.data?.reviewsRequireApproval} disabled={!canSettings || !settings.data} onChange={(v) => setSetting({ reviewsRequireApproval: v })} label="Require approval" />
            <div><div style={{ fontWeight: 600 }}>Approve reviews before they go live</div><div className="faint" style={{ fontSize: 12.5 }}>{settings.data?.reviewsRequireApproval ? "New and edited reviews wait here until you approve them." : "Reviews are published instantly. Turn on to moderate first."}</div></div></div>
          <div className="row" style={{ flex: "1 1 320px" }}><Switch checked={settings.data?.reviewsEnabled !== false} disabled={!canSettings || !settings.data} onChange={(v) => setSetting({ reviewsEnabled: v })} label="Accept new reviews" />
            <div><div style={{ fontWeight: 600 }}>Accept new reviews</div><div className="faint" style={{ fontSize: 12.5 }}>Turn off to stop customers posting. Existing reviews stay visible.</div></div></div>
        </div>
        {!canSettings && <div className="faint" style={{ fontSize: 12 }}><Icon name="lock" size={12} /> Only roles that can edit settings can change these two switches.</div>}
      </div>

      <Tabs<StatusKey> value={status} onChange={setStatus} items={[
        { key: "all", label: "All" }, { key: "pending", label: "Pending", count: sum?.pending, hot: true }, { key: "published", label: "Published" },
        { key: "hidden", label: "Hidden", count: sum?.hidden }, { key: "rejected", label: "Rejected", count: sum?.rejected },
      ]} />

      <div className="toolbar">
        <SearchInput value={q} onChange={setQ} placeholder="Search name, city or text" />
        <select className="select" style={{ width: 130, height: 34 }} value={rating} onChange={(e) => setRating(e.target.value)} aria-label="Rating"><option value="">Any rating</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} stars</option>)}</select>
        <select className="select" style={{ width: 150, height: 34 }} value={replied} onChange={(e) => setReplied(e.target.value)} aria-label="Replies"><option value="">Any replies</option><option value="0">Not replied</option><option value="1">Replied</option></select>
        <ExportButton<Review> filename="reviews" disabled={!d || d.pagination.total === 0}
          columns={[
            { header: "Date", get: (r) => r.createdAt }, { header: "Name", get: (r) => r.name }, { header: "City", get: (r) => r.city }, { header: "Role", get: (r) => r.role },
            { header: "Rating", get: (r) => r.rating }, { header: "Review", get: (r) => r.comment }, { header: "Status", get: (r) => (r.status === "approved" ? (r.isPublished ? "published" : "hidden") : r.status) },
            { header: "Team reply", get: (r) => r.adminReply?.text }, { header: "Edited by staff", get: (r) => (r.editedByAdmin ? "yes" : "no") },
          ]}
          fetchPage={(p) => adminApi.listReviews({ status, rating: rating ? Number(rating) : undefined, replied: replied || undefined, sort, q: dq || undefined, page: p, limit: 100 }).then((r) => ({ rows: r.data.reviews as Review[], totalPages: r.data.pagination.totalPages }))} />
        <select className="select" style={{ width: 150, height: 34 }} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="rating_low">Lowest rating</option><option value="rating_high">Highest rating</option></select>
      </div>

      {sel.length > 0 && (
        <div className="card row" style={{ marginBottom: 12, padding: "10px 14px", gap: 8, flexWrap: "wrap", background: "var(--surface-alt)" }}>
          <strong>{sel.length} selected</strong><div className="spacer" />
          <button className="btn btn-sm btn-secondary" disabled={busy} onClick={() => bulk("approve")}><Icon name="check" size={14} />Approve</button>
          <button className="btn btn-sm btn-outline" disabled={busy} onClick={() => bulk("reject")}><Icon name="ban" size={14} />Reject</button>
          <button className="btn btn-sm btn-outline" disabled={busy} onClick={() => bulk("hide")}><Icon name="eyeoff" size={14} />Hide</button>
          <button className="btn btn-sm btn-outline" disabled={busy} onClick={() => bulk("publish")}><Icon name="eye" size={14} />Publish</button>
          <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => bulk("delete")}><Icon name="trash" size={14} />Delete</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setSel([])}>Clear</button>
        </div>
      )}

      <div className="card card-flush">
        {list.loading && !d ? <SkeletonRows rows={5} cols={3} />
          : list.error ? <Empty icon="alert" title="Couldn't load reviews" hint={list.error} action={<button className="btn btn-outline" onClick={list.reload}>Try again</button>} />
          : reviews.length === 0 ? <Empty icon="star" title={status === "pending" ? "Nothing waiting for approval" : "No reviews found"} hint={status === "pending" ? "New reviews will appear here instantly when approval is on." : "Try a different filter."} />
          : (
            <>
              <div className="row" style={{ padding: "10px 18px", borderBottom: "1px solid var(--border)", gap: 10 }}>
                <input type="checkbox" checked={allOnPage} onChange={() => setSel(allOnPage ? [] : reviews.map((r) => r._id))} aria-label="Select all on this page" />
                <span className="muted" style={{ fontSize: 12.5 }}>Select all on this page</span>
              </div>
              {reviews.map((r) => (
                <div key={r._id} className="row" style={{ padding: "16px 18px", gap: 12, alignItems: "flex-start", borderBottom: "1px solid var(--border)", opacity: r.status === "approved" && !r.isPublished ? 0.7 : 1 }}>
                  <input type="checkbox" style={{ marginTop: 4 }} checked={sel.includes(r._id)} onChange={() => setSel((p) => (p.includes(r._id) ? p.filter((x) => x !== r._id) : [...p, r._id]))} aria-label={`Select review by ${r.name}`} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                      <strong>{r.name}</strong><span className="faint" style={{ fontSize: 12.5 }}>{r.role}{r.city ? ` · ${r.city}` : ""} · {timeAgo(r.createdAt)}</span><Stars n={r.rating} />{badgeFor(r)}
                    </div>
                    <p dir="auto" style={{ margin: "8px 0 0", whiteSpace: "pre-wrap", fontSize: 14, lineHeight: 1.6 }}>{r.comment}</p>
                    {r.editedByAdmin && <div className="faint" style={{ fontSize: 12, marginTop: 4 }}><Icon name="edit" size={12} /> Edited by staff{r.originalComment ? <> · <button className="btn btn-ghost btn-sm" style={{ padding: "0 4px", height: 20 }} onClick={() => toast.info(`Original: ${r.originalComment}`)}>see original</button></> : null}</div>}
                    {r.status === "rejected" && r.rejectionReason && <div style={{ fontSize: 12.5, marginTop: 6, color: "var(--crimson)" }}>Rejected: {r.rejectionReason}</div>}
                    {r.hasReply && r.adminReply && (
                      <div style={{ marginTop: 10, padding: "10px 12px", borderLeft: "3px solid var(--indigo)", background: "var(--surface-alt)", borderRadius: 8 }}>
                        <div className="faint" style={{ fontSize: 12, marginBottom: 2 }}>Team reply · {r.adminReply.byName}{r.adminReply.repliedAt ? ` · ${timeAgo(r.adminReply.repliedAt)}` : ""}</div>
                        <div dir="auto" style={{ fontSize: 13.5, whiteSpace: "pre-wrap" }}>{r.adminReply.text}</div>
                      </div>
                    )}
                    <div className="row" style={{ marginTop: 10, gap: 6, flexWrap: "wrap" }}>
                      {r.status === "pending" && <button className="btn btn-sm btn-secondary" disabled={busy} onClick={() => approve(r)}><Icon name="check" size={14} />Approve</button>}
                      {r.status !== "rejected" && <button className="btn btn-sm btn-outline" disabled={busy} onClick={() => setRejecting([r])}><Icon name="ban" size={14} />Reject</button>}
                      {r.status === "rejected" && <button className="btn btn-sm btn-outline" disabled={busy} onClick={() => approve(r)}><Icon name="check" size={14} />Approve instead</button>}
                      <button className="btn btn-sm btn-outline" onClick={() => setReplying(r)}><Icon name="chat" size={14} />{r.hasReply ? "Edit reply" : "Reply"}</button>
                      <button className="btn btn-sm btn-outline" onClick={() => setEditing(r)}><Icon name="edit" size={14} />Edit</button>
                      {r.status === "approved" && <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => toggle(r)}><Icon name={r.isPublished ? "eyeoff" : "eye"} size={14} />{r.isPublished ? "Hide" : "Publish"}</button>}
                      <button className="btn btn-sm btn-ghost" onClick={() => del(r)}><Icon name="trash" size={14} />Delete</button>
                    </div>
                  </div>
                </div>
              ))}
              <Pager page={page} totalPages={d.pagination.totalPages} total={d.pagination.total} onPage={setPage} />
            </>
          )}
      </div>

      <EditModal review={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); after(); }} />
      <ReplyModal review={replying} onClose={() => setReplying(null)} onDone={() => { setReplying(null); after(); }} />
      <RejectModal reviews={rejecting} onClose={() => setRejecting(null)} onDone={() => { setRejecting(null); setSel([]); after(); }} />
    </div>
  );
}

/* ------------------------------ Edit wording ------------------------------ */
function EditModal({ review, onClose, onDone }: { review: Review | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ comment: "", name: "", city: "", role: "donor" });
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (review) setF({ comment: review.comment, name: review.name, city: review.city || "", role: review.role }); }, [review]);
  const save = async () => {
    if (!review) return;
    setSaving(true);
    try { await adminApi.editReview(review._id, f); toast.success("Review updated"); onDone(); } catch (e) { toast.error(errMsg(e)); } finally { setSaving(false); }
  };
  return (
    <Modal open={!!review} title="Edit review" onClose={onClose} footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={saving || !f.comment.trim() || !f.name.trim()} onClick={save}>{saving ? "Saving…" : "Save changes"}</button></>}>
      {review && (
        <div style={{ display: "grid", gap: 12 }}>
          <div className="muted" style={{ fontSize: 13 }}>Use this to remove personal details or fix obvious typos. The customer's original wording is kept on file and the review is marked “edited by staff”. The star rating can't be changed.</div>
          <Field label="Review text" hint={`${f.comment.length}/500`}><textarea className="textarea" dir="auto" rows={5} maxLength={500} value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} /></Field>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            <Field label="Display name"><input className="input" maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="City"><input className="input" maxLength={80} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
            <Field label="Role"><select className="select" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="donor">Donor</option><option value="seeker">Seeker</option><option value="hospital">Hospital</option></select></Field>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* --------------------------------- Reply --------------------------------- */
function ReplyModal({ review, onClose, onDone }: { review: Review | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (review) setText(review.adminReply?.text || ""); }, [review]);
  const send = async () => { if (!review) return; setBusy(true); try { await adminApi.replyToReview(review._id, text); toast.success("Reply posted — the customer was notified"); onDone(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } };
  const remove = async () => { if (!review) return; setBusy(true); try { await adminApi.deleteReviewReply(review._id); toast.success("Reply removed"); onDone(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } };
  return (
    <Modal open={!!review} title={review?.hasReply ? "Edit your reply" : "Reply to review"} onClose={onClose}
      footer={<>{review?.hasReply && <button className="btn btn-ghost" style={{ marginRight: "auto" }} disabled={busy} onClick={remove}><Icon name="trash" size={14} />Remove reply</button>}<button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !text.trim()} onClick={send}>{busy ? "Posting…" : review?.hasReply ? "Update reply" : "Post reply"}</button></>}>
      {review && (
        <div style={{ display: "grid", gap: 12 }}>
          <div style={{ padding: "10px 12px", background: "var(--surface-alt)", borderRadius: 10 }}>
            <div className="row" style={{ gap: 8 }}><strong style={{ fontSize: 13.5 }}>{review.name}</strong><Stars n={review.rating} /></div>
            <div dir="auto" className="muted" style={{ fontSize: 13, marginTop: 4, whiteSpace: "pre-wrap" }}>{review.comment}</div>
          </div>
          <Field label="Your public reply" hint={`Shown under the review in the app and sent to the customer by notification and email. ${text.length}/600`}>
            <textarea className="textarea" dir="auto" rows={5} maxLength={600} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Thank you for your feedback…" />
          </Field>
        </div>
      )}
    </Modal>
  );
}

/* --------------------------------- Reject --------------------------------- */
function RejectModal({ reviews, onClose, onDone }: { reviews: Review[] | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (reviews) setReason(""); }, [reviews]);
  const go = async () => {
    if (!reviews) return;
    setBusy(true);
    try {
      if (reviews.length === 1) await adminApi.rejectReview(reviews[0]._id, reason); else await adminApi.bulkReviews(reviews.map((r) => r._id), "reject", reason);
      toast.success(`Rejected — the customer${reviews.length > 1 ? "s were" : " was"} told`); onDone();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!reviews} title={reviews && reviews.length > 1 ? `Reject ${reviews.length} reviews` : "Reject review"} onClose={onClose}
      footer={<><button className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-danger-solid" disabled={busy} onClick={go}>{busy ? "Rejecting…" : "Reject"}</button></>}>
      <div style={{ display: "grid", gap: 12 }}>
        <div className="muted" style={{ fontSize: 13 }}>Rejected reviews are not shown in the app. The customer gets a message with your reason and can edit and resubmit.</div>
        <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>{REASONS.map((x) => <button key={x} className="btn btn-outline btn-sm" onClick={() => setReason(x)}>{x}</button>)}</div>
        <Field label="Reason shown to the customer (optional)"><textarea className="textarea" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
