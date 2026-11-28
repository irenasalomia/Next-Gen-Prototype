"use client";

import { readJson } from "@/lib/http";
import { useState } from "react";

export default function AcceptButton({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/transfers/${token}/accept`, { method: "POST" });
    const data = await readJson(res);
    if (res.ok) window.location.href = "/tickets";
    else {
      setError(data.error ?? "Couldn't accept the ticket.");
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn" onClick={accept} disabled={busy}>{busy ? "Accepting…" : "Accept ticket"}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
