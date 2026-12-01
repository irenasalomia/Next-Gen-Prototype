"use client";

import { useState } from "react";
import { readJson } from "@/lib/http";
import { useT } from "@/components/LangProvider";

type Role = "fan" | "organiser";

// One sign-in page. New accounts choose fan or organiser; an email stays that kind of account.
// Organisers can add the code EPS gave them now, or later from their dashboard.
export default function LoginForm({ initialRole, fanNext, initialEmail }: { initialRole: Role; fanNext: string; initialEmail: string }) {
  const { t } = useT();
  const [role, setRole] = useState<Role>(initialRole);
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [orgCode, setOrgCode] = useState("");
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function post(url: string, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error ?? t("Something went wrong. Please try again."));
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
      setDemoCode(typeof data.demoCode === "string" ? data.demoCode : null);
      setStep("code");
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    const data = await post("/api/auth/verify", { email, code, role, name: name || undefined, organiserCode: orgCode || undefined });
    if (data) window.location.href = role === "organiser" ? "/org/insights" : data.onboard ? `/welcome?next=${encodeURIComponent(fanNext)}` : fanNext;
  }

  return (
    <div style={{ width: "100%", maxWidth: 420 }} className="stack">
      {step === "email" ? (
        <form onSubmit={requestCode} className="stack">
          <h1 className="display" style={{ fontSize: 40, margin: "8px 0 0" }}>{t("Sign in")}</h1>
          <div role="radiogroup" aria-label={t("Account type")} className="segmented">
            <button type="button" role="radio" aria-checked={role === "fan"} onClick={() => setRole("fan")}>{t("I'm going to events")}</button>
            <button type="button" role="radio" aria-checked={role === "organiser"} onClick={() => setRole("organiser")}>{t("I'm an organiser")}</button>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            {t("No password to remember: we'll email you a 6-digit code. New here? The same code creates your account.")}
            {role === "organiser" ? " " + t("Organiser accounts use their own email, separate from any fan account.") : ""}
          </p>
          <div>
            <label className="field" htmlFor="email">{t("Email")}</label>
            <input id="email" className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {role === "organiser" && (
            <>
              <div>
                <label className="field" htmlFor="org-name">{t("Your name or company (optional)")}</label>
                <input id="org-name" className="input" maxLength={80} autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label className="field" htmlFor="org-code">{t("Organiser code from EPS")}</label>
                <input id="org-code" className="input mono" maxLength={40} autoComplete="off" placeholder={t("EPS-XXXX-XXXX")}
                  value={orgCode} onChange={(e) => setOrgCode(e.target.value.toUpperCase())} />
                <p className="small muted" style={{ margin: "6px 0 0" }}>{t("Needed to create events. You can also add it later.")}</p>
              </div>
            </>
          )}
          <button type="submit" className="btn block" disabled={busy}>{busy ? "Sending…" : t("Email me a code")}</button>
          <p className="small muted" style={{ margin: 0 }}>{t("Coming next: passkeys (Face ID / fingerprint) and Google or Apple sign-in.")}</p>
        </form>
      ) : (
        <form onSubmit={verify} className="stack">
          <h1 className="display" style={{ fontSize: 40, margin: "8px 0 0" }}>{t("Check your email")}</h1>
          <p className="muted" style={{ margin: 0 }}>{t("We sent a 6-digit code to")}{" "}<strong style={{ color: "var(--text)" }}>{email}</strong>{t(". It works for 10 minutes.")}</p>
          {demoCode && (
            <p className="notice" style={{ margin: 0 }}>
              {t("Demo mode: no email service is connected, so here's your code:")}{" "}<strong className="mono" style={{ color: "var(--accent)" }}>{demoCode}</strong>
            </p>
          )}
          <div>
            <label className="field" htmlFor="code">{t("Code")}</label>
            <input id="code" className="input big-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required pattern="\d{6}"
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          </div>
          <button type="submit" className="btn block" disabled={busy || code.length !== 6}>{busy ? t("Checking…") : role === "organiser" ? t("Go to your dashboard") : t("Sign in")}</button>
          <button type="button" className="linkbtn" onClick={() => { setStep("email"); setCode(""); setError(null); }}>{t("Use a different email")}</button>
        </form>
      )}
      {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
      <p className="small muted" style={{ margin: 0 }}>{t("Gate staff:")}{" "}<a href="/gate/login">{t("unlock a scanner")}</a>.</p>
    </div>
  );
}
