"use client";

import { readJson } from "@/lib/http";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CURRENCIES, convertCents, money, type Currency } from "@/lib/money";

type Ev = { id: string; name: string; startsAt: string; status: string; currency: Currency; allowTransfers: boolean; allowResale: boolean; dynamicPricing: boolean; onsaleAt: string | null };
type Summary = {
  revenueCents: number; revenueTodayCents: number; sold: number; soldToday: number; held: number; checkedIn: number; resold: number;
  capacity: number; left: number;
  types: { id: string; name: string; capacity: number; sold: number; held: number; left: number }[];
  daily: { day: string; tickets: number }[];
};
type Measure = "tickets" | "revenue" | "orders";
type Dim = "type" | "day" | "weekday" | "hour" | "channel";
type Chart = { id?: string; measure: Measure; dimension: Dim; kind: "bars" | "line"; rows: { label: string; value: number }[] };

const MEASURES: [Measure, string][] = [["tickets", "Tickets sold"], ["revenue", "Revenue"], ["orders", "Orders"]];
const DIMS: [Dim, string][] = [["type", "Ticket type"], ["day", "Day"], ["weekday", "Day of week"], ["hour", "Time of day"], ["channel", "Sales channel"]];
const title = (m: Measure, d: Dim) => `${MEASURES.find((x) => x[0] === m)![1]} by ${DIMS.find((x) => x[0] === d)![1].toLowerCase()}`;
const REFRESH_MS = 5000;

export default function InsightsClient({ events, selectedId }: { events: Ev[]; selectedId: string }) {
  const router = useRouter();
  const ev = events.find((e) => e.id === selectedId)!;
  const [summary, setSummary] = useState<Summary | null>(null);
  const [saved, setSaved] = useState<Chart[]>([]);
  const [draft, setDraft] = useState<Chart>({ measure: "tickets", dimension: "type", kind: "bars", rows: [] });
  const [cur, setCur] = useState<Currency>(ev.currency);
  const [updated, setUpdated] = useState<number>(0);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);
  const [settings, setSettings] = useState<{ status: string; allowTransfers: boolean; allowResale: boolean; dynamicPricing: boolean; onsaleAt: string | null }>({ status: ev.status, allowTransfers: ev.allowTransfers, allowResale: ev.allowResale, dynamicPricing: ev.dynamicPricing, onsaleAt: ev.onsaleAt });

  const load = useCallback(async () => {
    const q = new URLSearchParams({ event: selectedId, measure: draft.measure, dimension: draft.dimension });
    const res = await fetch(`/api/org/insights?${q}`, { cache: "no-store" });
    if (res.status === 401) { window.location.href = "/login?as=organiser"; return; }
    if (!res.ok) { setError("Couldn't refresh the numbers. Retrying…"); return; }
    const data = await readJson(res);
    setError(null);
    setSummary(data.summary);
    setSaved(data.charts);
    setDraft((d) => ({ ...d, rows: data.preview }));
    setUpdated(Date.now());
  }, [selectedId, draft.measure, draft.dimension]);

  // Live: refresh every few seconds while the tab is visible.
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, REFRESH_MS);
    const c = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(t); clearInterval(c); };
  }, [load]);

  const m = (cents: number) => money(convertCents(cents, ev.currency, cur), cur);
  const fmtValue = (measure: Measure, v: number) => (measure === "revenue" ? m(v) : v.toLocaleString("en-GB"));
  const ago = updated ? Math.max(0, Math.round((now - updated) / 1000)) : null;

  async function saveSetting(patch: Partial<typeof settings>) {
    const prev = settings;
    setSettings({ ...settings, ...patch });
    const res = await fetch(`/api/org/events/${selectedId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    if (!res.ok) { setSettings(prev); setError("Couldn't save that setting."); return; }
    const data = await readJson(res);
    if (typeof data.alerted === "number" && data.alerted > 0) setNotice(`${data.alerted} ${data.alerted === 1 ? "fan was" : "fans were"} emailed that tickets are on sale.`);
    router.refresh();
  }

  async function addChart() {
    const res = await fetch("/api/org/charts", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId: selectedId, measure: draft.measure, dimension: draft.dimension, kind: draft.kind }),
    });
    if (res.ok) load(); else setError("Couldn't save the chart.");
  }

  async function removeChart(id: string) {
    const res = await fetch(`/api/org/charts/${id}`, { method: "DELETE" });
    if (res.ok) setSaved((s) => s.filter((c) => c.id !== id));
  }

  const maxDaily = Math.max(1, ...(summary?.daily.map((d) => d.tickets) ?? [1]));

  return (
    <div className="stack" style={{ gap: 24 }}>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div>
          <label className="small muted" htmlFor="ev" style={{ display: "block", marginBottom: 4 }}>Event</label>
          <select id="ev" className="input" style={{ fontWeight: 600, fontSize: 18, minHeight: 42, borderRadius: 10, background: "#121218", borderColor: "#2a2a35", width: "auto", maxWidth: "100%" }}
            value={selectedId} onChange={(e) => router.push(`/org/insights?event=${e.target.value}`)}>
            {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </div>
        <div className="row" style={{ gap: 10 }}>
          <span className="small muted row" style={{ gap: 8 }} aria-live="polite">
            <span className="live-dot" aria-hidden="true" /> Live · {ago === null ? "loading" : ago <= 1 ? "updated just now" : `updated ${ago}s ago`}
          </span>
          <a href={`/events/${selectedId}`} target="_blank" rel="noopener" className="chip">Public page</a>
          <div role="radiogroup" aria-label="Show money in" className="segmented">
            {CURRENCIES.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={cur === c} onClick={() => setCur(c)}>{c}</button>
            ))}
          </div>
        </div>
      </div>
      {cur !== ev.currency && <p className="small muted" style={{ margin: 0 }}>Sales happen in {ev.currency}. Other currencies are converted at fixed sample rates for display.</p>}
      {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
      {notice && <p className="notice" role="status" style={{ margin: 0 }}>{notice}</p>}

      {summary && (
        <>
          <section aria-label="Key numbers" className="kpi-strip">
            <div><span className="small muted">Revenue</span><span className="v">{m(summary.revenueCents)}</span><span className="small lime">+{m(summary.revenueTodayCents)} today</span></div>
            <div><span className="small muted">Tickets sold</span><span className="v">{summary.sold.toLocaleString("en-GB")}</span><span className="small muted">{summary.capacity ? Math.round((summary.sold / summary.capacity) * 100) : 0}% of {summary.capacity.toLocaleString("en-GB")}</span></div>
            <div><span className="small muted">Sold today</span><span className="v">{summary.soldToday}</span><span className="small muted">{summary.held} in checkout now</span></div>
            <div><span className="small muted">Tickets left</span><span className="v">{summary.left.toLocaleString("en-GB")}</span><span className="small muted">{summary.checkedIn} checked in · {summary.resold} resold</span></div>
          </section>

          <div className="split" style={{ gap: 24, alignItems: "stretch" }}>
            <section className="card stack" style={{ flex: "999 1 min(520px, 100%)", minWidth: 0, gap: 14, padding: "20px 22px" }}>
              <div className="row"><h2 className="quiet">Tickets sold per day</h2><span className="small muted">Last 14 days</span></div>
              <div className="cols" role="img" aria-label={`Tickets sold per day for the last 14 days: ${summary.daily.map((d) => d.tickets).join(", ")}`} style={{ height: 180 }}>
                {summary.daily.map((d, i) => (
                  <div key={d.day}>
                    <span>{d.tickets || ""}</span>
                    <div className={`col ${i === summary.daily.length - 1 ? "today" : ""}`} style={{ height: `${(d.tickets / maxDaily) * 85}%` }} />
                  </div>
                ))}
              </div>
              <div className="row small muted" style={{ flexWrap: "nowrap", gap: 6 }}>
                {summary.daily.map((d, i) => <span key={d.day} style={{ flex: 1, textAlign: "center", fontSize: 11 }}>{i === summary.daily.length - 1 ? "Today" : d.day.slice(8)}</span>)}
              </div>
            </section>

            <section className="card stack" style={{ flex: "1 1 min(300px, 100%)", minWidth: 0, gap: 18, padding: "20px 22px" }}>
              <h2 className="quiet">Tickets by category</h2>
              {summary.types.map((t) => (
                <div key={t.id} className="stack" style={{ gap: 8 }}>
                  <div className="row small" style={{ flexWrap: "nowrap" }}>
                    <span style={{ fontWeight: 600, fontSize: 14 }}>{t.name}</span>
                    <span className="soft" style={{ whiteSpace: "nowrap" }}>{t.sold} sold · <strong style={{ color: t.left / Math.max(1, t.capacity) < 0.1 ? "var(--amber)" : "var(--text)", fontWeight: 600 }}>{t.left} left</strong></span>
                  </div>
                  <div className="cat-bar" role="img" aria-label={`${t.name}: ${t.sold} sold, ${t.held} in checkout, ${t.left} left of ${t.capacity}`}>
                    <div className="sold" style={{ width: `${(t.sold / Math.max(1, t.capacity)) * 100}%` }} />
                    <div className="held" style={{ width: `${(t.held / Math.max(1, t.capacity)) * 100}%` }} />
                  </div>
                </div>
              ))}
            </section>
          </div>
        </>
      )}

      {saved.length > 0 && (
        <section className="stack" style={{ gap: 12 }}>
          <h2 className="quiet">Your charts</h2>
          <div className="grid-cards" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(320px, 100%), 1fr))" }}>
            {saved.map((c) => (
              <div key={c.id} className="card">
                <div className="row" style={{ marginBottom: 12, flexWrap: "nowrap" }}>
                  <strong style={{ fontWeight: 600, fontSize: 14 }}>{title(c.measure, c.dimension)}</strong>
                  <button type="button" className="btn small ghost" aria-label={`Remove chart ${title(c.measure, c.dimension)}`} onClick={() => removeChart(c.id!)}>×</button>
                </div>
                <ChartView chart={c} fmt={(v) => fmtValue(c.measure, v)} compact />
              </div>
            ))}
          </div>
        </section>
      )}

      {building ? (
        <section className="card">
          <div className="row">
            <h2 className="quiet">Build a chart</h2>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn small ghost" onClick={() => setBuilding(false)}>Close</button>
              <button type="button" className="btn small" onClick={async () => { await addChart(); setBuilding(false); }}>Add to dashboard</button>
            </div>
          </div>
          <div className="row" style={{ justifyContent: "flex-start", alignItems: "flex-start", gap: 18, marginTop: 16 }}>
            <Pills label="Measure" options={MEASURES} value={draft.measure} onPick={(v) => setDraft({ ...draft, measure: v })} />
            <Pills label="Split by" options={DIMS} value={draft.dimension} onPick={(v) => setDraft({ ...draft, dimension: v })} />
            <Pills label="Chart" options={[["bars", "Bars"], ["line", "Line"]]} value={draft.kind} onPick={(v) => setDraft({ ...draft, kind: v })} />
          </div>
          <h3 style={{ margin: "20px 0 12px", fontSize: 15, fontWeight: 600 }}>{title(draft.measure, draft.dimension)}</h3>
          <ChartView chart={draft} fmt={(v) => fmtValue(draft.measure, v)} />
        </section>
      ) : (
        <section className="card dashed row" style={{ padding: "18px 22px" }}>
          <div className="stack" style={{ gap: 2 }}>
            <h2 className="quiet">Your own charts</h2>
            <span className="small muted">Pick a measure and how to split it, then keep it on this page.</span>
          </div>
          <button type="button" className="btn small ghost" onClick={() => setBuilding(true)}>Build a chart</button>
        </section>
      )}

      <section className="card" style={{ padding: "20px 22px" }}>
        <h2 className="quiet">Event settings</h2>
        <p className="small muted" style={{ margin: "4px 0 8px" }}>Changes apply straight away.</p>
        <div className="row" style={{ flexWrap: "nowrap", padding: "12px 0", borderTop: "1px solid var(--line)" }}>
          <div className="stack" style={{ gap: 2 }}>
            <label htmlFor="status" style={{ fontWeight: 600 }}>Sales</label>
            <span className="small muted">Announced: fans can ask to be emailed. On sale: they get that email straight away.</span>
          </div>
          <select id="status" className="input" style={{ width: "auto", minHeight: 40, borderRadius: 10 }} value={settings.status}
            onChange={(e) => saveSetting({ status: e.target.value })}>
            {settings.status === "draft" && <option value="draft">Draft</option>}
            <option value="announced">Announced</option>
            <option value="on_sale">On sale</option>
            <option value="closed">Closed</option>
          </select>
        </div>
        {settings.status === "announced" && (
          <div className="row" style={{ padding: "12px 0", borderTop: "1px solid var(--line)" }}>
            <div className="stack" style={{ gap: 2 }}>
              <label htmlFor="onsale" style={{ fontWeight: 600 }}>Goes on sale at</label>
              <span className="small muted">Fans see a countdown. At this time it opens by itself and everyone waiting is emailed.</span>
            </div>
            <input id="onsale" type="datetime-local" className="input" style={{ width: "auto", minHeight: 40, borderRadius: 10 }}
              defaultValue={settings.onsaleAt ? toLocalInput(settings.onsaleAt) : ""}
              onChange={(e) => { const v = (e.target as HTMLInputElement).value; saveSetting({ onsaleAt: v ? new Date(v).toISOString() : null }); }} />
          </div>
        )}
        <Toggle label="Free transfers between fans" hint="The old code stops working; the new owner's name goes on the ticket" on={settings.allowTransfers}
          onChange={(on) => saveSetting({ allowTransfers: on })} />
        <Toggle label="Fan-to-fan resale" hint="Only here, never above face value" on={settings.allowResale}
          onChange={(on) => saveSetting({ allowResale: on })} />
        <Toggle label="Dynamic pricing" hint="+10% once half a ticket type is gone, +20% from 80%" on={settings.dynamicPricing}
          onChange={(on) => saveSetting({ dynamicPricing: on })} />
      </section>
    </div>
  );
}

// <input type="datetime-local"> wants local time without a zone.
function toLocalInput(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function Pills<T extends string>({ label, options, value, onPick }: { label: string; options: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <div>
      <span className="field" style={{ display: "block" }}>{label}</span>
      <div className="row" style={{ justifyContent: "flex-start", gap: 6 }}>
        {options.map(([id, text]) => (
          <button key={id} type="button" className="chip" aria-pressed={value === id} onClick={() => onPick(id)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

function ChartView({ chart, fmt, compact }: { chart: Chart; fmt: (v: number) => string; compact?: boolean }) {
  const rows = chart.rows;
  if (rows.length === 0) return <p className="muted small">No paid sales yet, so nothing to show.</p>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (chart.kind === "line" && rows.length > 1) {
    const pts = rows.map((r, i) => `${(i / (rows.length - 1)) * 580 + 10},${170 - (r.value / max) * 150}`).join(" ");
    return (
      <div>
        <svg viewBox="0 0 600 180" preserveAspectRatio="none" role="img" aria-label="Line chart" style={{ width: "100%", height: compact ? 120 : 180, display: "block" }}>
          <polyline points={pts} fill="none" stroke="#9B7BFF" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="row small muted" style={{ flexWrap: "nowrap", marginTop: 6 }}>
          {rows.map((r) => <span key={r.label} style={{ textAlign: "center" }}>{r.label}<br /><strong style={{ color: "var(--text)" }}>{fmt(r.value)}</strong></span>)}
        </div>
      </div>
    );
  }
  return (
    <div className="stack" style={{ gap: compact ? 6 : 10 }}>
      {rows.map((r) => (
        <div key={r.label} className="brow" style={compact ? { fontSize: 12 } : undefined}>
          <span className="soft">{r.label}</span>
          <div className="track" style={compact ? { height: 12 } : undefined}><div style={{ width: `${(r.value / max) * 100}%` }} /></div>
          <strong style={{ textAlign: "right" }}>{fmt(r.value)}</strong>
        </div>
      ))}
    </div>
  );
}

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="row" style={{ flexWrap: "nowrap", padding: "12px 0", borderTop: "1px solid var(--line)" }}>
      <div className="stack" style={{ gap: 2 }}>
        <strong>{label}</strong>
        <span className="small muted">{hint}</span>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)} />
    </div>
  );
}
