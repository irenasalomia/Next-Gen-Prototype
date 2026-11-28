"use client";

import { useState } from "react";

type Role = "fan" | "organiser";

export default function LoginForm({ next, initialRole, initialEmail }: { next: string; initialRole: Role; initialEmail: string }) {
  const [role, setRole] = useState<Role>(initialRole);
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function post(url: string, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
      return data;
    } catch (err) {
      setError((err as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    const data = await post("/api/auth/request-code", { email, role });
    if (data) {
      setDemoCode(data.demoCode ?? null);
      setStep("code");
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    const data = await post("/api/auth/verify", { email, code, role, name: name || undefined });
    if (data) window.location.href = role === "organiser" && next === "/tickets" ? "/org/insights" : next;
  }

  return (
    <div style={{ width: "100%", maxWidth: 420 }} className="stack">
      <div role="radiogroup" aria-label="Sign in as" className="segmented">
        <button type="button" role="radio" aria-checked={role === "fan"} onClick={() => setRole("fan")}>I'm going to events</button>
        <button type="button" role="radio" aria-checked={role === "organiser"} onClick={() => setRole("organiser")}>I'm an organiser</button>
      </div>

      {step === "email" ? (
        <form onSubmit={requestCode} className="stack">
          <h1 className="display" style={{ fontSize: 40, margin: "8px 0 0" }}>Sign in</h1>
          <p className="muted" style={{ margin: 0 }}>No password to remember. We'll email you a 6-digit code. New here? The same code creates your account.</p>
          <div>
            <label className="field" htmlFor="email">Email</label>
            <input id="email" className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {role === "organiser" && (
            <div>
              <label className="field" htmlFor="org-name">Your name or company (optional)</label>
              <input id="org-name" className="input" maxLength={80} autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
          )}
          <button type="submit" className="btn block" disabled={busy}>{busy ? "Sending…" : "Email me a code"}</button>
          <p className="small muted" style={{ margin: 0 }}>
            Coming next: passkeys (Face ID / fingerprint) and Google or Apple sign-in.
          </p>
        </form>
      ) : (
        <form onSubmit={verify} className="stack">
          <h1 className="display" style={{ fontSize: 40, margin: "8px 0 0" }}>Check your email</h1>
          <p className="muted" style={{ margin: 0 }}>We sent a 6-digit code to <strong style={{ color: "var(--text)" }}>{email}</strong>. It works for 10 minutes.</p>
          {demoCode && (
            <p className="notice" style={{ margin: 0 }}>
              Demo mode: no email service is connected, so here's your code: <strong className="mono" style={{ color: "var(--accent)" }}>{demoCode}</strong>
            </p>
          )}
          <div>
            <label className="field" htmlFor="code">Code</label>
            <input id="code" className="input big-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required pattern="\d{6}"
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          </div>
          <button type="submit" className="btn block" disabled={busy || code.length !== 6}>{busy ? "Checking…" : role === "organiser" ? "Go to your dashboard" : "Sign in"}</button>
          <button type="button" className="linkbtn" onClick={() => { setStep("email"); setCode(""); setError(null); }}>Use a different email</button>
        </form>
      )}
      {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
      <p className="small muted" style={{ margin: 0 }}>Gate staff: <a href="/gate/login">unlock a scanner</a>.</p>
    </div>
  );
}
