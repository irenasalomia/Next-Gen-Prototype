"use client";

import { useEffect, useRef, useState } from "react";
import type { RushStats } from "@/lib/rush";

const FANS = [1000, 5000, 10000, 20000];
const TICKETS = [500, 1000, 2000, 5000];
const BOTS = [0, 5000, 20000, 50000];
const FAILS = [0, 5, 10, 20];
const n = (v: number) => v.toLocaleString("en-GB");
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function Pick({ label, values, value, fmt, onPick }: { label: string; values: number[]; value: number; fmt: (v: number) => string; onPick: (v: number) => void }) {
  return (
    <div className="stack" style={{ gap: 6 }}>
      <span className="small muted">{label}</span>
      <div role="radiogroup" aria-label={label} className="segmented">
        {values.map((v) => <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onPick(v)}>{fmt(v)}</button>)}
      </div>
    </div>
  );
}

export default function RushSimulator({ sourceEventId, sourceName, initial }: { sourceEventId: string | null; sourceName: string; initial: RushStats | null }) {
  const [fans, setFans] = useState(10000);
  const [tickets, setTickets] = useState(2000);
  const [bots, setBots] = useState(20000);
  const [fail, setFail] = useState(10);
  const [stats, setStats] = useState<RushStats | null>(initial);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);

  async function run(id: string) {
    setRunning(true);
    stop.current = false;
    for (let i = 0; i < 400 && !stop.current; i++) {
      const res = await fetch(`/api/org/rush/${id}`, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) { setError(data?.error ?? "The simulation stopped."); break; }
      setStats(data);
      if (data.finished) break;
      await new Promise((r) => setTimeout(r, 350));
    }
    setRunning(false);
  }

  async function start() {
    if (!sourceEventId) return;
    setError(null);
    const res = await fetch("/api/org/rush", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId: sourceEventId, fans, tickets, bots, failPct: fail }) });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) { setError(data?.error ?? "Couldn't start."); return; }
    setStats(data);
    run(data.eventId);
  }

  async function remove() {
    if (!stats) return;
    stop.current = true;
    await fetch(`/api/org/rush/${stats.eventId}`, { method: "DELETE" });
    if (window.location.search.includes(stats.eventId)) window.location.href = "/org/insights"; else setStats(null);
  }

  const s = stats;
  const pct = s && s.capacity ? Math.min(100, (s.sold / s.capacity) * 100) : 0;
  return (
    <section className="card rush" aria-label="Simulate the rush">
      <div className="row">
        <div className="stack" style={{ gap: 2 }}>
          <h2 className="quiet">Simulate the rush</h2>
          <span className="small muted">Send thousands of simulated fans, bots and declined cards at a hidden copy of {sourceName}. It uses the same queue and checkout as real fans, so you can see it hold.</span>
        </div>
      </div>

      {!running && sourceEventId && (
        <div className="row" style={{ justifyContent: "flex-start", alignItems: "flex-end", gap: 18, marginTop: 16 }}>
          <Pick label="Fans" values={FANS} value={fans} fmt={n} onPick={setFans} />
          <Pick label="Tickets" values={TICKETS} value={tickets} fmt={n} onPick={setTickets} />
          <Pick label="Bots" values={BOTS} value={bots} fmt={(v) => (v ? n(v) : "None")} onPick={setBots} />
          <Pick label="Cards declined" values={FAILS} value={fail} fmt={(v) => `${v}%`} onPick={setFail} />
          <button type="button" className="btn" onClick={start}>{s ? "Run again" : "Start the rush"}</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}

      {s && (
        <div className="stack" style={{ gap: 16, marginTop: 20 }}>
          <div className="row">
            <strong aria-live="polite">{running ? "Selling…" : s.finished ? "Finished" : "Paused"} · {clock(s.secondsSimulated)} into the sale</strong>
            <span className="small muted">{n(s.fans)} fans for {n(s.capacity)} tickets</span>
          </div>
          <div>
            <div className="row small" style={{ marginBottom: 6 }}><span>Tickets sold</span><strong>{n(s.sold)} of {n(s.capacity)}</strong></div>
            <div className="cat-bar" style={{ height: 12 }}><div className="sold" style={{ width: `${pct}%` }} /></div>
          </div>
          <div className="rush-grid">
            <div className={`rush-stat ${s.oversold === 0 ? "good" : "bad"}`}><span className="v">{n(s.oversold)}</span><span>oversold · {n(s.ticketsIssued)} tickets issued for {n(s.capacity)} seats</span></div>
            <div className="rush-stat"><span className="v">{n(s.waiting)}</span><span>still in the queue</span></div>
            <div className="rush-stat"><span className="v">{n(s.letIn)}</span><span>let in to buy, in fair order</span></div>
            <div className="rush-stat"><span className="v">{n(s.botsBlocked)}</span><span>bots stopped at the bot check (simulated)</span></div>
            <div className="rush-stat"><span className="v">{n(s.joinsIgnored)}</span><span>refreshes ignored: one place per account</span></div>
            <div className="rush-stat"><span className="v">{n(s.paymentsFailed)}</span><span>cards declined → {n(s.ticketsReturned)} tickets back on sale</span></div>
            <div className="rush-stat"><span className="v">{n(s.paymentsOk)}</span><span>orders paid</span></div>
            <div className="rush-stat"><span className="v">{n(s.soldOutTold)}</span><span>told &quot;sold out&quot; straight away, not left waiting</span></div>
          </div>
          <div className="row" style={{ justifyContent: "flex-start", gap: 8 }}>
            <a className="btn small ghost" href={`/org/insights?event=${s.eventId}`}>Open its live insights</a>
            {running ? (
              <button type="button" className="btn small ghost" onClick={() => { stop.current = true; }}>Pause</button>
            ) : !s.finished ? (
              <button type="button" className="btn small ghost" onClick={() => run(s.eventId)}>Continue</button>
            ) : null}
            <button type="button" className="btn small ghost" onClick={remove}>Delete test</button>
          </div>
        </div>
      )}
    </section>
  );
}
