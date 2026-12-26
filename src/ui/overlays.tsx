import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";

// Drawn on the body: inside a page, an animated parent would make "fixed" mean the page
// instead of the window, and a dialog on a long page would open out of sight.
const onTop = (node: React.ReactElement) => createPortal(node, document.body);

/* ----------------------------- Modal ----------------------------- */
export function Modal({
  open, title, onClose, children, footer, wide,
}: {
  open: boolean; title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return onTop(
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
        {!footer && <div style={{ height: 14 }} />}
      </div>
    </div>
  );
}

/* ----------------------------- Drawer ----------------------------- */
export function Drawer({
  open, title, subtitle, onClose, children, actions,
}: {
  open: boolean; title: React.ReactNode; subtitle?: React.ReactNode; onClose: () => void; children: React.ReactNode; actions?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return onTop(
    <div className="drawer-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="drawer" role="dialog" aria-modal="true">
        <div className="drawer-head">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontFamily: "var(--font-display)", fontWeight: 600, fontSize: 17 }} className="truncate">{title}</div>
            {subtitle && <div className="muted truncate" style={{ fontSize: 12.5 }}>{subtitle}</div>}
          </div>
          {actions}
          <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button>
        </div>
        <div className="drawer-body scrollbar-thin">{children}</div>
      </aside>
    </div>
  );
}

/* ----------------------------- Toasts ----------------------------- */
type ToastItem = { id: number; kind: "success" | "error" | "info"; text: string };
const ToastCtx = createContext<{ success: (t: string) => void; error: (t: string) => void; info: (t: string) => void }>({
  success: () => {}, error: () => {}, info: () => {},
});
export const useToast = () => useContext(ToastCtx);

/* ----------------------------- Confirm / Prompt ----------------------------- */
type ConfirmOpts = {
  title: string; message?: React.ReactNode; confirmLabel?: string; danger?: boolean;
  // When set, a required text box is shown and its value is returned.
  askReason?: boolean; reasonLabel?: string; reasonPlaceholder?: string;
};
type Pending = ConfirmOpts & { resolve: (v: string | null) => void };
const ConfirmCtx = createContext<{
  confirm: (o: ConfirmOpts) => Promise<boolean>;
  prompt: (o: ConfirmOpts) => Promise<string | null>;
}>({ confirm: async () => false, prompt: async () => null });
export const useConfirm = () => useContext(ConfirmCtx);

export function OverlayProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const push = useCallback((kind: ToastItem["kind"], text: string) => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 6000 : 3600);
  }, []);
  // One toast per distinct failure within a few seconds, so a page firing 5 requests doesn't spam.
  const lastApiError = useRef({ msg: "", at: 0 });
  useEffect(() => {
    const h = (e: Event) => {
      const msg = String((e as CustomEvent).detail || "Request failed");
      const t = Date.now();
      if (lastApiError.current.msg === msg && t - lastApiError.current.at < 5000) return;
      lastApiError.current = { msg, at: t };
      push("error", msg);
    };
    window.addEventListener("admin:api-error", h);
    return () => window.removeEventListener("admin:api-error", h);
  }, [push]);
  const toastApi = useRef({
    success: (t: string) => push("success", t),
    error: (t: string) => push("error", t),
    info: (t: string) => push("info", t),
  }).current;

  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState("");

  const ask = useCallback((o: ConfirmOpts) => new Promise<string | null>((resolve) => {
    setReason("");
    setPending({ ...o, resolve });
  }), []);
  const api = useRef({
    confirm: async (o: ConfirmOpts) => (await ask(o)) !== null,
    prompt: (o: ConfirmOpts) => ask({ ...o, askReason: true }),
  }).current;

  const close = (value: string | null) => {
    pending?.resolve(value);
    setPending(null);
  };

  return (
    <ToastCtx.Provider value={toastApi}>
      <ConfirmCtx.Provider value={api}>
        {children}
        <Modal
          open={!!pending}
          title={pending?.title || ""}
          onClose={() => close(null)}
          footer={
            <>
              <button className="btn btn-outline" onClick={() => close(null)}>Cancel</button>
              <button
                className={`btn ${pending?.danger ? "btn-danger-solid" : "btn-primary"}`}
                disabled={!!pending?.askReason && !reason.trim()}
                onClick={() => close(pending?.askReason ? reason.trim() : "ok")}
              >
                {pending?.confirmLabel || "Confirm"}
              </button>
            </>
          }
        >
          {pending?.message && <p className="muted" style={{ marginTop: 4, lineHeight: 1.55 }}>{pending.message}</p>}
          {pending?.askReason && (
            <div className="field" style={{ marginTop: 10 }}>
              <label>{pending.reasonLabel || "Reason"}</label>
              <textarea className="textarea" rows={3} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder={pending.reasonPlaceholder || "Kept in the audit log"} />
            </div>
          )}
        </Modal>
        <div className="toasts" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.kind}`}>
              <Icon name={t.kind === "error" ? "alert" : t.kind === "success" ? "check" : "info"} size={18} />
              <div style={{ flex: 1 }}>{t.text}</div>
            </div>
          ))}
        </div>
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  );
}
