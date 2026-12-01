"use client";

import { readJson } from "@/lib/http";
import { useRef, useState } from "react";
import { useT } from "@/components/LangProvider";

export default function ResaleBuy({ listingId, typeName, price, below }: { listingId: string; typeName: string; price: string; below: string | null }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef<string>("");

  async function buy(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    if (!key.current) key.current = crypto.randomUUID();
    try {
      const res = await fetch(`/api/resale/${listingId}/buy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, holderName: name, idempotencyKey: key.current }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error ?? t("Couldn't reserve this ticket."));
      window.location.href = data.redirect;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <div className="row">
        <div className="stack" style={{ gap: 2 }}>
          <strong>{typeName}</strong>
          <span className="small muted">{below ? `Below face value (${below})` : t("At face value")}</span>
        </div>
        <div className="row" style={{ gap: 12 }}>
          <strong style={{ fontSize: 20 }}>{price}</strong>
          {!open && <button type="button" className="btn small" onClick={() => setOpen(true)}>{t("Buy")}</button>}
        </div>
      </div>
      {open && (
        <form onSubmit={buy} className="stack" style={{ marginTop: 14 }}>
          <div className="grid-2">
            <div>
              <label className="field" htmlFor={`rn-${listingId}`}>{t("Name on the ticket")}</label>
              <input id={`rn-${listingId}`} className="input" required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="field" htmlFor={`re-${listingId}`}>{t("Your email")}</label>
              <input id={`re-${listingId}`} className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>
          <div className="row" style={{ justifyContent: "flex-start" }}>
            <button type="submit" className="btn small" disabled={busy}>{busy ? t("Holding it for you…") : `Pay ${price}`}</button>
            <button type="button" className="linkbtn" onClick={() => setOpen(false)}>{t("Cancel")}</button>
          </div>
          {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
        </form>
      )}
    </div>
  );
}
