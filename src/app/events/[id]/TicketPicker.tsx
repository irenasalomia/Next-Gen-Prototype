"use client";

import { readJson } from "@/lib/http";
import { useRef, useState } from "react";
import Script from "next/script";
import { money, dynamicPrice } from "@/lib/money";
import { useT } from "@/components/LangProvider";

type TicketType = { id: string; name: string; priceCents: number; basePriceCents: number; remaining: number; capacity: number; reserved: number; maxPerOrder: number };

export default function TicketPicker(props: {
  eventId: string; currency: string; dynamicPricing: boolean; types: TicketType[]; turnstileSiteKey?: string; signedIn: boolean;
}) {
  const { t: tt } = useT();
  const { eventId, currency, types, dynamicPricing, turnstileSiteKey } = props;
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turnstileRef = useRef<HTMLDivElement>(null);
  // Same selection → same key, so a double-click or retry returns the same hold.
  const lastKey = useRef<{ sig: string; key: string } | null>(null);

  const selected = types.filter((t) => (qty[t.id] ?? 0) > 0);
  const count = selected.reduce((a, t) => a + qty[t.id], 0);
  const total = selected.reduce((a, t) => a + qty[t.id] * t.priceCents, 0);

  async function start() {
    if (busy || count === 0) return;
    setBusy(true);
    setError(null);
    const items = selected.map((t) => ({ ticketTypeId: t.id, quantity: qty[t.id] }));
    const sig = JSON.stringify(items);
    if (lastKey.current?.sig !== sig) lastKey.current = { sig, key: crypto.randomUUID() };
    const token = turnstileRef.current?.querySelector<HTMLInputElement>("input[name='cf-turnstile-response']")?.value;
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, items, idempotencyKey: lastKey.current.key, turnstileToken: token || undefined }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error ?? tt("Something went wrong. Please try again."));
      window.location.href = `/checkout/${data.orderId}`;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
      (window as unknown as { turnstile?: { reset?: () => void } }).turnstile?.reset?.();
    }
  }

  return (
    <div className="stack">
      {turnstileSiteKey && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />}
      <p className="small muted" style={{ margin: 0 }}>{tt("No booking fees. Held for 10 minutes while you add names and pay.")}</p>
      {types.map((t) => {
        const n = qty[t.id] ?? 0;
        const max = Math.min(t.maxPerOrder, t.remaining);
        // Next price step with dynamic pricing: +10% from 50% taken, +20% from 80%.
        const share = t.capacity ? t.reserved / t.capacity : 1;
        const next = dynamicPricing && share < 0.8 ? dynamicPrice(t.basePriceCents, share < 0.5 ? t.capacity * 0.5 : t.capacity * 0.8, t.capacity, true) : null;
        return (
          <div key={t.id} className="card" style={{ background: "var(--bg)", borderColor: n > 0 ? "var(--accent)" : undefined, padding: 14 }}>
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <div className="stack" style={{ gap: 3, minWidth: 0 }}>
                <div className="row" style={{ justifyContent: "flex-start", gap: 8 }}>
                  <strong>{t.name}</strong>
                  {t.remaining > 0 && t.remaining / t.capacity < 0.1 && <span className="badge amber">{tt("FEW LEFT")}</span>}
                </div>
                <strong style={{ fontSize: 18 }}>{t.priceCents === 0 ? tt("Free") : money(t.priceCents, currency)}</strong>
                {dynamicPricing && next !== null && next > t.priceCents && t.remaining > 0 && (
                  <span className="small muted">{tt("Goes up to {price} as it sells", { price: money(next, currency) })}</span>
                )}
              </div>
              {t.remaining <= 0 ? (
                <span className="badge line">{tt("SOLD OUT")}</span>
              ) : (
                <div className="stepper">
                  <button type="button" aria-label={`One fewer ${t.name}`} disabled={n === 0} onClick={() => setQty({ ...qty, [t.id]: n - 1 })}>−</button>
                  <output aria-live="polite">{n}</output>
                  <button type="button" className="plus" aria-label={`One more ${t.name}`} disabled={n >= max} onClick={() => setQty({ ...qty, [t.id]: n + 1 })}>+</button>
                </div>
              )}
            </div>
          </div>
        );
      })}
      <div className="row" style={{ borderTop: "1px solid var(--line)", paddingTop: 14 }}>
        <span className="muted">{count === 1 ? "1 ticket" : `${count} tickets`}</span>
        <strong style={{ fontSize: 26 }}>{money(total, currency)}</strong>
      </div>
      {turnstileSiteKey && <div ref={turnstileRef} className="cf-turnstile" data-sitekey={turnstileSiteKey} />}
      {props.signedIn ? (
        <button type="button" className="btn block" disabled={busy || count === 0} onClick={start}>
          {busy ? <><span className="spinner" aria-hidden="true" />{" "}{tt("Holding your tickets…")}</> : "Continue"}
        </button>
      ) : (
        // Sign in first, so the 10-minute hold doesn't tick away while you do.
        <a className="btn block" href={`/login?next=${encodeURIComponent(`/events/${eventId}`)}`}>{tt("Sign in to buy")}</a>
      )}
      {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
    </div>
  );
}
