import React, { useEffect, useState } from "react";
import PageLoading from "../ui/PageLoading";
import { adminApi } from "../api/admin";
import { useAdminAuth } from "../context/AdminAuthContext";

type Session = { _id: string; adminName: string; ipAddress: string; userAgent: string; createdAt: string };
type Event = { _id: string; action: string; actorName: string; createdAt: string };
type Allow = { _id: string; cidr: string; label: string };

function TwoFactorCard() {
  const { admin } = useAdminAuth();
  const [enabled, setEnabled] = useState<boolean | null>(admin?.totpEnabled ?? false);
  const [pending, setPending] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [otpToken, setOtpToken] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [showDisable, setShowDisable] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const startSetup = async () => {
    setBusy(true);
    setMsg("");
    try {
      const res = await adminApi.setupTwoFactor();
      setPending({ secret: res.data.secret, otpauthUri: res.data.otpauthUri });
    } catch {
      setMsg("Couldn't start setup — try again.");
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    setBusy(true);
    setMsg("");
    try {
      await adminApi.confirmTwoFactor(otpToken);
      setEnabled(true);
      setPending(null);
      setOtpToken("");
      setMsg("2FA is now on for your account.");
    } catch (err: any) {
      setMsg(err?.response?.data?.message ?? "That code didn't match — try the current one.");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    setMsg("");
    try {
      await adminApi.disableTwoFactor(disablePassword);
      setEnabled(false);
      setShowDisable(false);
      setDisablePassword("");
      setMsg("2FA turned off for your account.");
    } catch (err: any) {
      setMsg(err?.response?.data?.message ?? "Couldn't disable — check your password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <strong>Two-factor authentication — {admin?.name ?? "your account"}</strong>
      <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4, marginBottom: 14 }}>
        Real enforcement, per admin — once confirmed, every future login for this account requires a 6-digit code from your authenticator app.
      </div>

      {msg && <div style={{ fontSize: 13, marginBottom: 12, color: "var(--teal)" }}>{msg}</div>}

      {enabled === true ? (
        showDisable ? (
          <div style={{ display: "flex", gap: 10 }}>
            <input className="input" type="password" placeholder="Confirm your password" value={disablePassword} onChange={(e) => setDisablePassword(e.target.value)} style={{ flex: 1 }} />
            <button className="btn btn-outline" onClick={disable} disabled={busy || !disablePassword}>Turn off 2FA</button>
            <button className="btn btn-ghost" onClick={() => setShowDisable(false)}>Cancel</button>
          </div>
        ) : (
          <button className="btn btn-outline" onClick={() => setShowDisable(true)}>Turn off 2FA</button>
        )
      ) : pending ? (
        <div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 8 }}>
            Add this key to Google Authenticator, Authy, or 1Password (manual entry — no camera needed), then enter the 6-digit code it shows.
          </div>
          <div style={{ background: "var(--bg-alt, #f4f4f4)", padding: "10px 12px", borderRadius: 8, fontFamily: "monospace", fontSize: 14, letterSpacing: 1, marginBottom: 12, wordBreak: "break-all" }}>
            {pending.secret}
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <input className="input" inputMode="numeric" placeholder="123456" value={otpToken} onChange={(e) => setOtpToken(e.target.value.replace(/\D/g, "").slice(0, 6))} style={{ width: 140, letterSpacing: 3, textAlign: "center" }} maxLength={6} />
            <button className="btn btn-primary" onClick={confirm} disabled={busy || otpToken.length !== 6}>Confirm & enable</button>
            <button className="btn btn-ghost" onClick={() => setPending(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button className="btn btn-primary" onClick={startSetup} disabled={busy}>Set up 2FA</button>
      )}
    </div>
  );
}

export default function SecurityCenter() {
  const [data, setData] = useState<{ sessions: Session[]; events: Event[]; allowlist: Allow[]; note: string } | null>(null);
  const [cidr, setCidr] = useState("");
  const [label, setLabel] = useState("");

  const load = () => adminApi.security().then((res) => setData(res.data));
  useEffect(() => { load(); }, []);

  const addRange = async () => {
    if (!cidr) return;
    await adminApi.addAllowlistEntry({ cidr, label });
    setCidr(""); setLabel("");
    load();
  };
  const removeRange = async (a: Allow) => { await adminApi.removeAllowlistEntry(a._id); load(); };

  if (!data) return <PageLoading />;

  return (
    <div>
      <h1 style={{ marginTop: 0, marginBottom: 16 }}>Security Center</h1>
      <div className="card" style={{ marginBottom: 16, background: "rgba(245,166,35,0.08)", border: "1px solid var(--amber)", fontSize: 13 }}>{data.note}</div>

      <TwoFactorCard />

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
        <div className="card">
          <strong>Recent admin sessions</strong>
          <div style={{ marginTop: 14 }}>
            {data.sessions.length === 0 ? <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>No sessions logged yet.</div> : data.sessions.map((s) => (
              <div key={s._id} style={{ padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{s.adminName}</div>
                <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>{s.ipAddress || "unknown IP"} · {new Date(s.createdAt).toLocaleString()}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <strong>Security event log</strong>
          <div style={{ marginTop: 14 }}>
            {data.events.length === 0 ? <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>No security events yet.</div> : data.events.map((e) => (
              <div key={e._id} style={{ padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
                <div style={{ fontSize: 13 }}>{e.action}</div>
                <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>{e.actorName} · {new Date(e.createdAt).toLocaleString()}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <strong>IP allowlist (admin console)</strong>
        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 6, marginBottom: 14 }}>
          Real enforcement — active only once "Restrict admin login to IP allowlist" is on in Settings AND at least one range exists here.
        </div>
        <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
          <input className="input" placeholder="203.99.12.0/24" value={cidr} onChange={(e) => setCidr(e.target.value)} />
          <input className="input" placeholder="Label (e.g. HQ — Lahore)" value={label} onChange={(e) => setLabel(e.target.value)} />
          <button className="btn btn-primary" onClick={addRange}>Add range</button>
        </div>
        {data.allowlist.map((a) => (
          <div key={a._id} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
            <span style={{ fontSize: 13 }}><code>{a.cidr}</code> {a.label && `— ${a.label}`}</span>
            <button className="btn btn-ghost" onClick={() => removeRange(a)}>Remove</button>
          </div>
        ))}
      </div>
    </div>
  );
}
