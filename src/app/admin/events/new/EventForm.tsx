"use client";

import { useState } from "react";

type TypeRow = { name: string; price: string; capacity: string; maxPerOrder: string };
const emptyRow = (): TypeRow => ({ name: "", price: "", capacity: "", maxPerOrder: "6" });

export default function EventForm() {
  const [name, setName] = useState("");
  const [venue, setVenue] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [currency, setCurrency] = useState<"EUR" | "RON">("EUR");
  const [onSale, setOnSale] = useState(false);
  const [types, setTypes] = useState<TypeRow[]>([{ name: "General Access", price: "", capacity: "", maxPerOrder: "6" }]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const update = (i: number, field: keyof TypeRow, value: string) =>
    setTypes((rows) => rows.map((r, j) => (j === i ? { ...r, [field]: value } : r)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/admin/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        venue,
        startsAtLocal: startsAt,
        status: onSale ? "on_sale" : "draft",
        currency,
        ticketTypes: types.map((t) => ({
          name: t.name,
          priceCents: Math.round(Number(t.price) * 100), // typed in lei/euro, stored in cents
          capacity: Number(t.capacity),
          maxPerOrder: Number(t.maxPerOrder),
        })),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) window.location.href = "/admin";
    else {
      setError(data.error ?? "Couldn't create the event");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="card">
        <label htmlFor="name">Event name</label>
        <input id="name" required minLength={3} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        <label htmlFor="venue">Venue</label>
        <input id="venue" required minLength={2} maxLength={160} value={venue} onChange={(e) => setVenue(e.target.value)} />
        <label htmlFor="starts">Starts (Bucharest time)</label>
        <input id="starts" type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        <label htmlFor="currency">Currency</label>
        <select id="currency" value={currency} onChange={(e) => setCurrency(e.target.value as "EUR" | "RON")}>
          <option value="EUR">EUR</option>
          <option value="RON">RON</option>
        </select>
      </div>

      {types.map((t, i) => (
        <div className="card" key={i}>
          <div className="row">
            <strong>Ticket type {i + 1}</strong>
            {types.length > 1 && (
              <button type="button" className="link-button" onClick={() => setTypes((r) => r.filter((_, j) => j !== i))}>
                Remove
              </button>
            )}
          </div>
          <label htmlFor={`t${i}-name`}>Name</label>
          <input id={`t${i}-name`} required value={t.name} onChange={(e) => update(i, "name", e.target.value)} />
          <div className="grid3">
            <div>
              <label htmlFor={`t${i}-price`}>Price ({currency})</label>
              <input id={`t${i}-price`} type="number" min="0" step="0.01" required value={t.price} onChange={(e) => update(i, "price", e.target.value)} />
            </div>
            <div>
              <label htmlFor={`t${i}-cap`}>Tickets available</label>
              <input id={`t${i}-cap`} type="number" min="1" step="1" required value={t.capacity} onChange={(e) => update(i, "capacity", e.target.value)} />
            </div>
            <div>
              <label htmlFor={`t${i}-max`}>Max per order</label>
              <input id={`t${i}-max`} type="number" min="1" max="10" step="1" required value={t.maxPerOrder} onChange={(e) => update(i, "maxPerOrder", e.target.value)} />
            </div>
          </div>
        </div>
      ))}

      {types.length < 10 && (
        <button type="button" className="secondary" onClick={() => setTypes((r) => [...r, emptyRow()])}>
          + Add ticket type
        </button>
      )}

      <div className="card">
        <label className="checkbox">
          <input type="checkbox" checked={onSale} onChange={(e) => setOnSale(e.target.checked)} /> Put on sale straight away
        </label>
        <button type="submit" disabled={busy}>{busy ? "Creating…" : "Create event"}</button>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </form>
  );
}
