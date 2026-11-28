"use client";

import { readJson } from "@/lib/http";
import { useState } from "react";
import { CURRENCIES, money, type Currency } from "@/lib/money";

type Category = "festival" | "concert" | "comedy" | "family" | "other";
type TypeRow = { name: string; price: string; qty: string };
type Photo = { file: File; url: string };

const EXAMPLE = "Rooftop techno night at Linea, Bucharest, Saturday 5 June 2027 from 22:00. 300 general tickets at 90 lei, 40 VIP at 200 lei.";

/** Shrinks a photo in the browser (max 1600 px, JPEG) so uploads stay small and fast. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read photo"))), "image/jpeg", 0.85));
}

export default function CreateEventForm() {
  const [sentence, setSentence] = useState(EXAMPLE);
  const [drafting, setDrafting] = useState(false);
  const [drafted, setDrafted] = useState(false);
  const [name, setName] = useState("");
  const [venue, setVenue] = useState("");
  const [city, setCity] = useState("");
  const [category, setCategory] = useState<Category>("concert");
  const [startsAt, setStartsAt] = useState("");
  const [description, setDescription] = useState("");
  const [currency, setCurrency] = useState<Currency>("EUR");
  const [types, setTypes] = useState<TypeRow[]>([{ name: "General", price: "", qty: "" }]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [rules, setRules] = useState({ allowTransfers: true, allowResale: false, dynamicPricing: false, limit: true });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function draft() {
    setDrafting(true);
    setError(null);
    try {
      const res = await fetch("/api/org/draft", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sentence }) });
      const d = await readJson(res);
      if (!res.ok) throw new Error(d.error);
      setName(d.name); setVenue(d.venue); setCity(d.city); setCategory(d.category);
      setStartsAt(d.startsAtLocal); setDescription(d.description); setCurrency(d.currency);
      setTypes(d.ticketTypes);
      setDrafted(true);
    } catch (err) {
      setError((err as Error).message || "Couldn't draft that. Fill in the form below instead.");
    } finally {
      setDrafting(false);
    }
  }

  const editType = (i: number, field: keyof TypeRow, value: string) => setTypes((rows) => rows.map((r, j) => (j === i ? { ...r, [field]: value } : r)));
  const parsedTypes = types.map((t) => ({ name: t.name.trim(), priceCents: Math.round(Number(t.price) * 100), capacity: Number(t.qty) }));
  const validTypes = parsedTypes.filter((t) => t.name.length >= 2 && Number.isFinite(t.priceCents) && t.priceCents >= 0 && Number.isInteger(t.capacity) && t.capacity > 0);
  const basics = name.trim().length >= 3 && venue.trim().length >= 2 && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(startsAt);
  const ready = basics && validTypes.length === parsedTypes.length && validTypes.length > 0;
  const prices = validTypes.map((t) => t.priceCents);

  async function publish(asDraft: boolean) {
    if (!ready || busy) return;
    setBusy("Creating your event…");
    setError(null);
    try {
      const res = await fetch("/api/org/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name, venue, city, description, category, startsAtLocal: startsAt, currency,
          publish: !asDraft, allowTransfers: rules.allowTransfers, allowResale: rules.allowResale,
          dynamicPricing: rules.dynamicPricing, maxPerOrder: rules.limit ? 6 : 10, ticketTypes: validTypes,
        }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error ?? "Couldn't create the event.");
      for (let i = 0; i < photos.length; i++) {
        setBusy(`Uploading photo ${i + 1} of ${photos.length}…`);
        const form = new FormData();
        form.append("photo", await shrink(photos[i].file), `photo-${i + 1}.jpg`);
        const up = await fetch(`/api/org/events/${data.id}/photos`, { method: "POST", body: form });
        if (!up.ok) console.warn("Photo upload failed", await up.text());
      }
      window.location.href = `/org/insights?event=${data.id}`;
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  const RULES: { id: keyof typeof rules; label: string; hint: string; detail?: string }[] = [
    { id: "allowTransfers", label: "Free transfers between fans", hint: "Fans pass a ticket on in the app; the old code stops working." },
    { id: "allowResale", label: "Fan-to-fan resale", hint: "Fans who can't go resell here, never above face value.", detail: "Price cap: what the fan paid" },
    { id: "dynamicPricing", label: "Dynamic pricing", hint: "Prices step up as each ticket type sells, like early-bird tiers.", detail: "+10% after 50% sold · +20% after 80% sold" },
    { id: "limit", label: "Max 6 tickets per order", hint: "Keeps bots from buying in bulk (off = 10)." },
  ];

  return (
    <div className="split">
      <div className="main stack" style={{ gap: 18 }}>
        <section className="card" style={{ borderColor: drafted ? undefined : "var(--accent)" }}>
          <label className="field" htmlFor="sentence" style={{ color: "var(--accent)" }}>1 · Describe your event</label>
          <textarea id="sentence" className="input" rows={3} maxLength={1000} value={sentence} onChange={(e) => setSentence(e.target.value)} />
          <div className="row" style={{ marginTop: 12 }}>
            <span className="small muted">Include the date, place and ticket prices if you know them.</span>
            <button type="button" className="btn small" onClick={draft} disabled={drafting || sentence.trim().length < 5}>
              {drafting ? "Drafting…" : drafted ? "Draft again" : "Draft my event"}
            </button>
          </div>
        </section>

        <section className="card stack">
          <span className="field">2 · Check the details</span>
          <div className="grid-2">
            <div style={{ gridColumn: "1 / -1" }}>
              <label className="field" htmlFor="name">Event name</label>
              <input id="name" className="input" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rooftop Techno Night" />
            </div>
            <div>
              <label className="field" htmlFor="starts">Date and time (Bucharest)</label>
              <input id="starts" className="input" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            </div>
            <div>
              <label className="field" htmlFor="category">Category</label>
              <select id="category" className="input" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                <option value="festival">Festival</option><option value="concert">Concert</option><option value="comedy">Comedy</option>
                <option value="family">Family</option><option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="field" htmlFor="venue">Venue</label>
              <input id="venue" className="input" maxLength={160} value={venue} onChange={(e) => setVenue(e.target.value)} />
            </div>
            <div>
              <label className="field" htmlFor="city">City</label>
              <input id="city" className="input" maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <label className="field" htmlFor="desc">Description</label>
              <textarea id="desc" className="input" rows={3} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What should fans know?" />
            </div>
          </div>

          <div>
            <span className="field">Photos (optional)</span>
            <p className="small muted" style={{ margin: "0 0 10px" }}>The first photo is the cover. Up to 8, JPG, PNG or WebP.</p>
            <div className="grid-cards" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: 10 }}>
              {photos.map((p, i) => (
                <div key={p.url} style={{ position: "relative", height: 100, borderRadius: 14, overflow: "hidden", border: "1px solid var(--line-2)" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`Event photo ${i + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  {i === 0 && <span className="badge" style={{ position: "absolute", left: 6, top: 6, background: "var(--accent)", color: "var(--accent-ink)" }}>COVER</span>}
                  <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => { URL.revokeObjectURL(p.url); setPhotos((ps) => ps.filter((_, j) => j !== i)); }}
                    style={{ position: "absolute", right: 4, top: 4, width: 32, height: 32, borderRadius: 999, border: 0, background: "var(--bg)", color: "var(--text)" }}>×</button>
                </div>
              ))}
              {photos.length < 8 && (
                <label htmlFor="photos" className="card dashed" style={{ height: 100, padding: 0, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, cursor: "pointer" }}>
                  + Add photos
                </label>
              )}
            </div>
            <input id="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only"
              onChange={(e) => {
                const files: File[] = Array.from((e.target as HTMLInputElement).files ?? []).filter((f: File) => f.type.startsWith("image/"));
                setPhotos((ps) => [...ps, ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, 8));
                e.target.value = "";
              }} />
          </div>

          <div className="row" style={{ alignItems: "flex-end", marginTop: 8 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>Tickets</h3>
            <div className="row" style={{ gap: 8 }}>
              <label className="field" htmlFor="cur" style={{ margin: 0 }}>Currency</label>
              <select id="cur" className="input" style={{ width: "auto", minHeight: 40 }} value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
          {types.map((t, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr) minmax(0,1fr) 44px", gap: 8 }}>
              <input className="input" aria-label={`Ticket type ${i + 1} name`} placeholder="Ticket type" value={t.name} onChange={(e) => editType(i, "name", e.target.value)} />
              <input className="input" aria-label={`Ticket type ${i + 1} price in ${currency}`} placeholder={`Price (${currency})`} inputMode="decimal" value={t.price} onChange={(e) => editType(i, "price", e.target.value)} />
              <input className="input" aria-label={`Ticket type ${i + 1} quantity`} placeholder="How many" inputMode="numeric" value={t.qty} onChange={(e) => editType(i, "qty", e.target.value)} />
              <button type="button" className="btn small ghost" aria-label={`Remove ticket type ${i + 1}`} disabled={types.length === 1} onClick={() => setTypes((r) => r.filter((_, j) => j !== i))}>×</button>
            </div>
          ))}
          {types.length < 10 && (
            <button type="button" className="btn small ghost" style={{ alignSelf: "flex-start" }} onClick={() => setTypes((r) => [...r, { name: "", price: "", qty: "" }])}>+ Add ticket type</button>
          )}
        </section>

        <section className="card">
          <span className="field">3 · Your rules</span>
          {RULES.map((r) => (
            <div key={r.id} className="row" style={{ flexWrap: "nowrap", padding: "12px 0", borderTop: "1px solid var(--line)" }}>
              <div className="stack" style={{ gap: 2 }}>
                <strong>{r.label}</strong>
                <span className="small muted">{r.hint}</span>
                {r.detail && rules[r.id] && <span className="badge line" style={{ alignSelf: "flex-start", marginTop: 6, color: "var(--accent)" }}>{r.detail}</span>}
              </div>
              <button type="button" role="switch" aria-checked={rules[r.id]} aria-label={r.label} className="switch"
                onClick={() => setRules({ ...rules, [r.id]: !rules[r.id] })} />
            </div>
          ))}
          <p className="small muted" style={{ margin: "8px 0 0" }}>Every ticket always carries the fan's name. You can change these later on the insights page.</p>
        </section>
      </div>

      <aside className="side stack" aria-label="Preview and publish" style={{ gap: 16 }}>
        <span className="field">How fans will see it</span>
        <div className="event-card">
          <div className={`tile ${photos[0] ? "photo" : `cat-${category}`}`} style={photos[0] ? { backgroundImage: `url(${photos[0].url})` } : undefined}>
            <strong className="display" style={{ fontSize: 26, background: photos[0] ? "var(--accent)" : undefined, padding: photos[0] ? "2px 6px" : 0 }}>{name || "Your event name"}</strong>
          </div>
          <div style={{ padding: 16 }} className="stack">
            <span className="soft small">{startsAt ? new Date(startsAt).toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short" }) : "Date and time"}</span>
            <span className="small muted">{[venue, city].filter(Boolean).join(", ") || "Venue, city"}</span>
            <strong style={{ color: "var(--accent)" }}>{prices.length ? (Math.min(...prices) === 0 ? "Free" : `from ${money(Math.min(...prices), currency)}`) : "Prices appear here"}</strong>
          </div>
        </div>

        <div className="card stack" style={{ gap: 8 }}>
          {[["Name, date and place", basics], ["Every ticket type has a name, price and quantity", validTypes.length > 0 && validTypes.length === parsedTypes.length], ["Payouts via Stripe (test mode)", true]].map(([label, ok]) => (
            <div key={label as string} className="row" style={{ justifyContent: "flex-start", flexWrap: "nowrap" }}>
              <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 999, background: ok ? "var(--accent)" : "var(--line-2)", flex: "none" }} />
              <span className={ok ? undefined : "muted"}>{label as string}{ok ? "" : " (missing)"}</span>
            </div>
          ))}
        </div>

        <button type="button" className="btn block" disabled={!ready || !!busy} onClick={() => publish(false)}>{busy ?? "Publish and go on sale"}</button>
        <button type="button" className="btn block ghost" disabled={!ready || !!busy} onClick={() => publish(true)}>Save as draft</button>
        {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
        <p className="small muted" style={{ margin: 0 }}>Drafting reads your sentence with simple rules in this prototype; in production an AI model does it.</p>
      </aside>
    </div>
  );
}
