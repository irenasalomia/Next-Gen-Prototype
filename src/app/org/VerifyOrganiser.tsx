"use client";

import { useState } from "react";
import { readJson } from "@/lib/http";

/** Shown to organiser accounts that haven't entered their EPS organiser code yet. */
export default function VerifyOrganiser({ email }: { email: string }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/org/verify-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
    const data = await readJson(res);
    if (res.ok) window.location.reload();
    else {
      setError(data.error ?? "That code didn't work.");
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ maxWidth: 560 }}>
      <h1 className="display">Verify your organiser account</h1>
      <p className="soft" style={{ margin: 0 }}>
        To keep fans safe, every organiser is checked by EPS before selling tickets. Enter the organiser code we sent you to start creating events.
      </p>
      <form onSubmit={submit} className="card stack">
        <div>
          <label className="field" htmlFor="org-code">Organiser code</label>
          <input id="org-code" className="input mono" required minLength={4} maxLength={40} autoComplete="off" placeholder="EPS-XXXX-XXXX"
            value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        </div>
        <button type="submit" className="btn block" disabled={busy}>{busy ? "Checking…" : "Verify and continue"}</button>
        {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
      </form>
      <p className="small muted" style={{ margin: 0 }}>
        No code yet? Ask the EPS team, mentioning the email you signed in with ({email}).
      </p>
    </div>
  );
}
