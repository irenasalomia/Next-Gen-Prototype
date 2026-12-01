"use client";

import { readJson } from "@/lib/http";
import { useState } from "react";
import { CURRENCIES, money, type Currency } from "@/lib/money";
import Select from "@/components/Select";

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

  const capacity = validTypes.reduce((a, t) => a + t.capacity, 0);
  const maxRevenue = validTypes.reduce((a, t) => a + t.capacity * t.priceCents, 0);
  const steps: [string, boolean][] = [["Describe", drafted || basics], ["Details", basics], ["Tickets", validTypes.length > 0 && validTypes.length === parsedTypes.length], ["Rules", true]];
  const fromPrice = prices.length ? (Math.min(...prices) === 0 ? "Free" : `from ${money(Math.min(...prices), currency)}`) : null;
  const when = startsAt ? new Date(startsAt).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : null;

  return (
    <div className="create">
      <ol className="create-steps" aria-label="Steps">
        {steps.map(([label, done], i) => (
          <li key={label} className={done ? "done" : undefined}><span className="num">{done ? "✓" : i + 1}</span>{label}</li>
        ))}
      </ol>

      <div className="create-grid">
        <div className="create-main">
          <section className="create-card describe">
            <header><span className="num">1</span><div><h2>Describe it in one sentence</h2><p>Date, place and prices if you know them. We fill in the form for you.</p></div></header>
            <label className="sr-only" htmlFor="sentence">Describe your event</label>
            <textarea id="sentence" className="input" rows={3} maxLength={1000} value={sentence} onChange={(e) => setSentence(e.target.value)} />
            <div className="row">
              <span className="small muted">{drafted ? "Drafted. Check everything below." : "Try the example, or write your own."}</span>
              <button type="button" className="btn small" onClick={draft} disabled={drafting || sentence.trim().length < 5}>
                {drafting ? "Drafting…" : drafted ? "Draft again" : "Fill in the form"}
              </button>
            </div>
          </section>

          <section className="create-card">
            <header><span className="num">2</span><div><h2>Details</h2><p>What fans see on the event page.</p></div></header>
            <div className="field-grid">
              <div className="span-2">
                <label className="field" htmlFor="name">Event name</label>
                <input id="name" className="input" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Rooftop Techno Night" />
              </div>
              <div>
                <label className="field" htmlFor="starts">Date and time (Bucharest)</label>
                <input id="starts" className="input" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
              </div>
              <Select label="Category" value={category} onChange={(v) => setCategory(v as Category)}
                options={[{ value: "festival", label: "Festival" }, { value: "concert", label: "Concert" }, { value: "comedy", label: "Comedy" }, { value: "family", label: "Family" }, { value: "other", label: "Other" }]} />
              <div>
                <label className="field" htmlFor="venue">Venue</label>
                <input id="venue" className="input" maxLength={160} value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Linea / Closer to the Moon" />
              </div>
              <div>
                <label className="field" htmlFor="city">City</label>
                <input id="city" className="input" maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} placeholder="Bucharest" />
              </div>
              <div className="span-2">
                <label className="field" htmlFor="desc">Description</label>
                <textarea id="desc" className="input" rows={3} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Line-up, doors, age limit…" />
              </div>
            </div>

            <div className="photo-drop">
              <span className="field">Photos <span className="muted">· optional, the first is the cover</span></span>
              <div className="photo-grid">
                {photos.map((p, i) => (
                  <div key={p.url} className="photo-thumb">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt={`Event photo ${i + 1}`} />
                    {i === 0 && <span className="badge">COVER</span>}
                    <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => { URL.revokeObjectURL(p.url); setPhotos((ps) => ps.filter((_, j) => j !== i)); }}>×</button>
                  </div>
                ))}
                {photos.length < 8 && (
                  <label htmlFor="photos" className="photo-add">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                    <span>Add photos</span>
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
          </section>

          <section className="create-card">
            <header>
              <span className="num">3</span>
              <div><h2>Tickets</h2><p>One row per ticket type.</p></div>
              <div style={{ marginLeft: "auto", width: 110 }}>
                <Select label="Currency" size="sm" value={currency} onChange={(v) => setCurrency(v as Currency)} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
              </div>
            </header>
            <div className="ticket-rows" role="table" aria-label="Ticket types">
              <div className="ticket-row head" role="row">
                <span role="columnheader">Ticket type</span><span role="columnheader">Price ({currency})</span><span role="columnheader">Quantity</span><span />
              </div>
              {types.map((t, i) => (
                <div key={i} className="ticket-row" role="row">
                  <input className="input" aria-label={`Ticket type ${i + 1} name`} placeholder="General" value={t.name} onChange={(e) => editType(i, "name", e.target.value)} />
                  <input className="input" aria-label={`Ticket type ${i + 1} price in ${currency}`} placeholder="0.00" inputMode="decimal" value={t.price} onChange={(e) => editType(i, "price", e.target.value)} />
                  <input className="input" aria-label={`Ticket type ${i + 1} quantity`} placeholder="100" inputMode="numeric" value={t.qty} onChange={(e) => editType(i, "qty", e.target.value)} />
                  <button type="button" className="icon-btn" aria-label={`Remove ticket type ${i + 1}`} disabled={types.length === 1} onClick={() => setTypes((r) => r.filter((_, j) => j !== i))}>×</button>
                </div>
              ))}
            </div>
            <div className="row">
              {types.length < 10 ? (
                <button type="button" className="btn small ghost" onClick={() => setTypes((r) => [...r, { name: "", price: "", qty: "" }])}>+ Add a ticket type</button>
              ) : <span />}
              <span className="small soft">{capacity ? <><strong style={{ color: "var(--text)" }}>{capacity.toLocaleString("en-GB")}</strong> tickets · up to <strong style={{ color: "var(--text)" }}>{money(maxRevenue, currency)}</strong></> : "Totals appear here"}</span>
            </div>
          </section>

          <section className="create-card">
            <header><span className="num">4</span><div><h2>Your rules</h2><p>Change any of these later from Insights.</p></div></header>
            {RULES.map((r) => (
              <div key={r.id} className="rule-row">
                <div className="stack" style={{ gap: 2 }}>
                  <strong>{r.label}</strong>
                  <span className="small muted">{r.hint}</span>
                  {r.detail && rules[r.id] && <span className="small lime">{r.detail}</span>}
                </div>
                <button type="button" role="switch" aria-checked={rules[r.id]} aria-label={r.label} className="switch"
                  onClick={() => setRules({ ...rules, [r.id]: !rules[r.id] })} />
              </div>
            ))}
            <p className="small muted" style={{ margin: 0 }}>Every ticket always carries the fan&apos;s name.</p>
          </section>
        </div>

        <aside className="create-side" aria-label="Preview and publish">
          <span className="field">Preview</span>
          <article className="post">
            <header className="post-head">
              <span className="post-badge" style={{ width: 40, height: 40, background: "var(--accent)" }} />
              <span className="stack" style={{ gap: 0, flex: 1, minWidth: 0 }}>
                <span className="post-name">{name || "Your event name"}</span>
                <span className="small muted">{category[0].toUpperCase() + category.slice(1)}</span>
              </span>
              <span className="badge" style={{ fontSize: 11 }}>ON SALE</span>
            </header>
            <div className={`post-media ${photos[0] ? "" : `cat-${category}`}`} style={photos[0] ? { backgroundImage: `url(${photos[0].url})` } : { background: "var(--panel-2)" }}>
              {!photos[0] && <span className="muted small">Cover photo</span>}
            </div>
            <div className="post-text" style={{ paddingTop: 12 }}>
              <span className="small soft">{when ?? "Date and time"} · {[venue, city].filter(Boolean).join(", ") || "Venue, city"}</span>
              <strong className="lime">{fromPrice ?? "Prices appear here"}</strong>
            </div>
          </article>

          <ul className="checklist">
            {([["Name, date and place", basics], ["Every ticket type has a name, price and quantity", steps[2][1]], ["Payouts through Stripe (test mode)", true]] as [string, boolean][]).map(([label, ok]) => (
              <li key={label} className={ok ? "ok" : undefined}><span aria-hidden="true">{ok ? "✓" : ""}</span>{label}{ok ? "" : <span className="sr-only"> (missing)</span>}</li>
            ))}
          </ul>

          <button type="button" className="btn block" disabled={!ready || !!busy} onClick={() => publish(false)}>{busy ?? "Publish and go on sale"}</button>
          <button type="button" className="btn block ghost" disabled={!ready || !!busy} onClick={() => publish(true)}>Save as draft</button>
          {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
          <p className="small muted" style={{ margin: 0 }}>In this prototype the sentence is read with simple rules; in production an AI model does it.</p>
        </aside>
      </div>
    </div>
  );
}
