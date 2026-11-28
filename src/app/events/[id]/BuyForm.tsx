"use client";

import { useRef, useState } from "react";
import Script from "next/script";
import type { TicketType } from "@/lib/inventory";
import { money } from "@/lib/format";

type Props = { eventId: string; ticketTypes: TicketType[]; turnstileSiteKey?: string };

export default function BuyForm({ eventId, ticketTypes, turnstileSiteKey }: Props) {
  const [qty, setQty] = useState<Record<string, number>>({});
  const [names, setNames] = useState<Record<string, string[]>>({});
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Idempotency: the same cart keeps the same key, so double-clicks and retries
  // return the same order. Changing the cart gets a fresh key.
  const lastKey = useRef<{ signature: string; key: string } | null>(null);

  const setQuantity = (typeId: string, n: number) => {
    setQty((q) => ({ ...q, [typeId]: n }));
    setNames((all) => {
      const current = all[typeId] ?? [];
      return { ...all, [typeId]: Array.from({ length: n }, (_, i) => current[i] ?? "") };
    });
  };

  const setName = (typeId: string, i: number, value: string) =>
    setNames((all) => ({ ...all, [typeId]: (all[typeId] ?? []).map((v, j) => (j === i ? value : v)) }));

  const selected = ticketTypes.filter((t) => (qty[t.id] ?? 0) > 0);
  const total = selected.reduce((sum, t) => sum + t.priceCents * qty[t.id], 0);
  const currency = ticketTypes[0]?.currency ?? "EUR";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError(null);

    const items = selected.map((t) => ({
      ticketTypeId: t.id,
      quantity: qty[t.id],
      holderNames: (names[t.id] ?? []).map((n) => n.trim()),
    }));
    if (items.length === 0) return setError("Choose at least one ticket.");

    const signature = JSON.stringify({ email: email.trim().toLowerCase(), items });
    if (lastKey.current?.signature !== signature) {
      lastKey.current = { signature, key: crypto.randomUUID() };
    }

    const form = new FormData(e.currentTarget);
    setBusy(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          email,
          items,
          idempotencyKey: lastKey.current.key,
          turnstileToken: (form.get("cf-turnstile-response") as string) || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
      window.location.href = data.redirect; // Stripe Checkout, or the order page on a retry
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
      (window as any).turnstile?.reset?.();
    }
  }

  return (
    <form onSubmit={submit}>
      {turnstileSiteKey && (
        <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />
      )}

      {ticketTypes.map((t) => {
        const max = Math.min(t.maxPerOrder, t.remaining);
        const n = qty[t.id] ?? 0;
        return (
          <div className="card" key={t.id}>
            <div className="row">
              <div>
                <strong>{t.name}</strong>
                <div className="price">{money(t.priceCents, t.currency)}</div>
              </div>
              {t.remaining <= 0 ? (
                <span className="badge out">Sold out</span>
              ) : (
                <div className="row">
                  {t.remaining < 50 && <span className="badge low">Few left</span>}
                  <select
                    aria-label={`Number of ${t.name} tickets`}
                    value={n}
                    onChange={(e) => setQuantity(t.id, Number(e.target.value))}
                  >
                    {Array.from({ length: max + 1 }, (_, i) => (
                      <option key={i} value={i}>{i}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            {Array.from({ length: n }, (_, i) => (
              <div key={i}>
                <label htmlFor={`${t.id}-${i}`}>Attendee {i + 1}: full name</label>
                <input
                  id={`${t.id}-${i}`}
                  required
                  minLength={2}
                  maxLength={80}
                  autoComplete={i === 0 ? "name" : "off"}
                  value={names[t.id]?.[i] ?? ""}
                  onChange={(e) => setName(t.id, i, e.target.value)}
                />
              </div>
            ))}
          </div>
        );
      })}

      {selected.length > 0 && (
        <div className="card">
          <label htmlFor="email">Email for your tickets</label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {turnstileSiteKey && (
            <div className="cf-turnstile" data-sitekey={turnstileSiteKey} style={{ marginTop: 12 }} />
          )}
          <div className="total">Total: {money(total, currency)}</div>
          <p className="muted" style={{ fontSize: 13, margin: "4px 0 0" }}>
            Your tickets are held for 10 minutes while you pay.
          </p>
          <button type="submit" disabled={busy}>{busy ? "Reserving…" : "Continue to payment"}</button>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      )}
    </form>
  );
}
