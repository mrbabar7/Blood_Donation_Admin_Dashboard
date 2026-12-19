import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAdminAuth } from "../context/AdminAuthContext";
import { adminApi } from "../api/admin";
import { apiError } from "../api/client";
import { APP_NAME } from "../constants";
import Icon from "../ui/Icon";
import { EcgLine } from "../ui/charts";

export default function Login() {
  const { login } = useAdminAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "bootstrap">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [otpToken, setOtpToken] = useState("");
  const [needsOtp, setNeedsOtp] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (mode === "bootstrap") {
        await adminApi.bootstrap({ name, email, password });
        await login(email, password);
      } else {
        await login(email, password, needsOtp ? otpToken : undefined);
      }
      navigate("/");
    } catch (err: any) {
      if (err?.response?.data?.requiresOtp) {
        setNeedsOtp(true);
        setError(err.response.data.message || "Enter your 6-digit authenticator code.");
      } else {
        setError(apiError(err));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", display: "grid", gridTemplateColumns: "minmax(0,1.1fr) minmax(0,1fr)" }} className="grid-stack">
      <div className="hide-sm" style={{ background: "var(--side-bg)", color: "#fff", padding: 48, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div className="row" style={{ gap: 12 }}>
          <span style={{ width: 38, height: 38, borderRadius: 11, background: "var(--crimson)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Icon name="drop" size={21} stroke={2} /></span>
          <span style={{ fontFamily: "var(--font-display)", fontWeight: 600, fontSize: 18 }}>{APP_NAME}</span>
        </div>
        <div>
          <div style={{ opacity: 0.9, marginBottom: 18 }}><EcgLine height={70} urgent /></div>
          <h2 style={{ fontSize: 34, lineHeight: 1.12, margin: 0, fontWeight: 600, maxWidth: 440 }}>The control room for every request, donor and conversation.</h2>
          <p style={{ color: "rgba(255,255,255,.6)", maxWidth: 420, marginTop: 14 }}>Verify organisations, answer users live, shape what the app says and does — without shipping a release.</p>
        </div>
        <span style={{ fontSize: 12.5, color: "rgba(255,255,255,.4)" }}>Staff access only. Every action is written to the audit log.</span>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <form onSubmit={submit} style={{ width: "100%", maxWidth: 380 }}>
          <h1 style={{ margin: "0 0 4px", fontSize: 28 }}>
            {needsOtp ? "Verify it's you" : mode === "login" ? "Sign in" : "Create the first admin"}
          </h1>
          <p className="muted" style={{ margin: "0 0 24px" }}>
            {needsOtp ? "Enter the 6-digit code from your authenticator app." : mode === "login" ? "Use your staff account." : "Runs once — it switches itself off after the first account exists."}
          </p>

          <div style={{ display: "grid", gap: 14 }}>
            {needsOtp ? (
              <input className="input" inputMode="numeric" autoFocus placeholder="123456" value={otpToken}
                onChange={(e) => setOtpToken(e.target.value.replace(/\D/g, "").slice(0, 6))}
                style={{ letterSpacing: 6, textAlign: "center", fontSize: 22, height: 50 }} maxLength={6} required />
            ) : (
              <>
                {mode === "bootstrap" && (
                  <div className="field"><label>Full name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} required /></div>
                )}
                <div className="field"><label>Email</label><input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
                <div className="field">
                  <label>Password</label>
                  <div className="search">
                    <input className="input" style={{ paddingLeft: 12, paddingRight: 40 }} type={showPw ? "text" : "password"} autoComplete="current-password" value={password}
                      onChange={(e) => setPassword(e.target.value)} required minLength={mode === "bootstrap" ? 8 : undefined} />
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? "Hide password" : "Show password"} style={{ position: "absolute", right: 3, top: 3 }}>
                      <Icon name={showPw ? "eyeoff" : "eye"} size={16} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {error && <div role="alert" style={{ color: "var(--crimson)", fontSize: 13.5, marginTop: 14 }}>{error}</div>}

          <button className="btn btn-primary" type="submit" disabled={loading || (needsOtp && otpToken.length !== 6)} style={{ width: "100%", height: 44, marginTop: 20 }}>
            {loading ? "Please wait…" : needsOtp ? "Verify and sign in" : mode === "login" ? "Sign in" : "Create admin and sign in"}
          </button>

          <div style={{ textAlign: "center", marginTop: 18, fontSize: 13 }} className="muted">
            {needsOtp ? (
              <a href="#" onClick={(e) => { e.preventDefault(); setNeedsOtp(false); setOtpToken(""); setError(""); }} style={{ color: "var(--crimson)", fontWeight: 600 }}>Use a different account</a>
            ) : mode === "login" ? (
              <>First time here? <a href="#" onClick={(e) => { e.preventDefault(); setMode("bootstrap"); }} style={{ color: "var(--crimson)", fontWeight: 600 }}>Create the first admin</a></>
            ) : (
              <>Already have an account? <a href="#" onClick={(e) => { e.preventDefault(); setMode("login"); }} style={{ color: "var(--crimson)", fontWeight: 600 }}>Sign in</a></>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
