"use client";

import { readJson } from "@/lib/http";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useT } from "@/components/LangProvider";

type Item = { ticketTypeId: string; name: string; quantity: number; holderNames: string[]; holderEmails: string[] };
type Summary = { eventName: string; when: string; lines: { label: string; amount: string }[]; total: string; free: boolean };

const HOLD_SECONDS = 600;

export default function DetailsForm(props: {
  orderId: string; expiresAt: string; accountEmail: string; accountName: string; items: Item[]; locked: boolean; summary: Summary;
}) {
  const { t } = useT();
  const { orderId, expiresAt, items, summary, locked } = props;
  // Tickets and the receipt go to the signed-in account. Names and emails are only asked for
  // tickets that go to someone else.
  const email = props.accountEmail;
  const [myName, setMyName] = useState(props.accountName);
  const [split, setSplit] = useState(items.some((i) => i.holderEmails.length > 0));
  const [names, setNames] = useState<string[][]>(items.map((i, a) => Array.from({ length: i.quantity }, (_, k) => i.holderNames[k] ?? (a === 0 && k === 0 ? props.accountName : ""))));
  const [emails, setEmails] = useState<string[][]>(items.map((i) => Array.from({ length: i.quantity }, (_, k) => i.holderEmails[k] ?? "")));
  const [left, setLeft] = useState(() => Math.max(0, Math.round((Date.parse(expiresAt) - Date.now()) / 1000)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(0, Math.round((Date.parse(expiresAt) - Date.now()) / 1000))), 1000);
    return () => clearInterval(t);
  }, [expiresAt]);

  const set = (which: "n" | "e", i: number, k: number, v: string) =>
    (which === "n" ? setNames : setEmails)((all) => all.map((row, a) => (a === i ? row.map((x, b) => (b === k ? v : x)) : row)));

  // Who gets what: tickets grouped by the address they'll be emailed to.
  const delivery = useMemo(() => {
    const groups = new Map<string, number>();
    items.forEach((it, i) => names[i].forEach((_, k) => {
      const to = (split ? emails[i][k] || email : email).trim().toLowerCase();
      groups.set(to, (groups.get(to) ?? 0) + 1);
    }));
    return [...groups.entries()];
  }, [items, names, emails, email, split]);

  const expired = left === 0;
  const clock = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || expired) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/details`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          split,
          items: items.map((it, i) => ({
            ticketTypeId: it.ticketTypeId,
            holderNames: split ? names[i].map((n) => n.trim()) : names[i].map(() => myName.trim()),
            holderEmails: split ? emails[i].map((m, k) => (m.trim() || email).toLowerCase()) : undefined,
          })),
        }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error ?? t("Something went wrong. Please try again."));
      window.location.href = data.redirect;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  let n = 0;
  return (
    <form onSubmit={submit} className="split">
      <div className="main stack" style={{ gap: 16 }}>
        <p className="soft" style={{ margin: 0 }}>{t("Signed in as")}{" "}<strong style={{ color: "var(--text)" }}>{email}</strong>{t(". Your receipt and tickets go there.")}</p>

        <h2 className="display" style={{ margin: "16px 0 0" }}>{t("Who's going?")}</h2>
        <div role="radiogroup" aria-label={t("Where should the tickets go?")} className="segmented" style={{ alignSelf: "flex-start" }}>
          <button type="button" role="radio" aria-checked={!split} disabled={locked} onClick={() => setSplit(false)}>{t("All to me")}</button>
          <button type="button" role="radio" aria-checked={split} disabled={locked} onClick={() => setSplit(true)}>{t("Share with friends")}</button>
        </div>

        {!split && (
          props.accountName ? (
            <p className="muted" style={{ margin: 0 }}>
              {items.reduce((a, it) => a + it.quantity, 0) === 1 ? t("Your ticket is in your name, {name}. You can transfer it to a friend later.", { name: props.accountName }) : t("All tickets are in your name, {name}. You can transfer any of them to a friend later.", { name: props.accountName })}
            </p>
          ) : (
            <div className="card" style={{ maxWidth: 640 }}>
              <label className="field" htmlFor="my-name">{t("Your full name (checked at the gate)")}</label>
              <input id="my-name" className="input" required minLength={2} maxLength={80} autoComplete="name" disabled={locked} value={myName} onChange={(e) => setMyName(e.target.value)} />
            </div>
          )
        )}
        {split && <p className="muted" style={{ margin: 0 }}>{t("Each ticket carries one name, checked at the gate. Leave an email empty to keep that ticket with you.")}</p>}

        {split && items.map((it, i) =>
          names[i].map((name, k) => {
            n += 1;
            const id = `${it.ticketTypeId}-${k}`;
            return (
              <div key={id} className="card grid-2" style={{ gap: 14 }}>
                <div>
                  <label className="field" htmlFor={`n-${id}`}>{t("Ticket")}{" "}{n} · {it.name} · {t("full name")}</label>
                  <input id={`n-${id}`} className="input" required minLength={2} maxLength={80} autoComplete={n === 1 ? "name" : "off"} disabled={locked} value={name} onChange={(e) => set("n", i, k, e.target.value)} />
                </div>
                {split && (
                  <div>
                    <label className="field" htmlFor={`e-${id}`}>{t("Send this ticket to")}</label>
                    <input id={`e-${id}`} className="input" type="email" placeholder={email || "their@email.com"} autoComplete="off" disabled={locked} value={emails[i][k]} onChange={(e) => set("e", i, k, e.target.value)} />
                  </div>
                )}
              </div>
            );
          }),
        )}
      </div>

      <aside className="side stack" aria-label={t("Order summary")} style={{ gap: 16 }}>
        {expired ? (
          <div className="card" style={{ borderColor: "var(--amber)", background: "#2a1a0a" }}>
            <strong style={{ color: "var(--amber)" }}>{t("Your hold ended")}</strong>
            <p style={{ margin: "6px 0 0" }} className="small">{t("The tickets went back on sale and you weren't charged.")}{" "}<Link href="/">{t("Choose again")}</Link></p>
          </div>
        ) : (
          <section className="timer" role="timer" aria-label={`Tickets held for ${clock}`}>
            <strong className="small" style={{ letterSpacing: "0.04em" }}>{t("YOUR TICKETS ARE HELD")}</strong>
            <div className="row" style={{ alignItems: "flex-end", marginTop: 4 }}>
              <span>{t("Nobody else can buy them for")}</span>
              <span className="clock" aria-hidden="true">{clock}</span>
            </div>
            <div className="bar"><div style={{ width: `${Math.min(100, (left / HOLD_SECONDS) * 100)}%` }} /></div>
          </section>
        )}

        <section className="card">
          <strong>{summary.eventName}</strong>
          <div className="small muted">{summary.when}</div>
          <div className="stack" style={{ gap: 6, marginTop: 14 }}>
            {summary.lines.map((l) => (
              <div key={l.label} className="row"><span>{l.label}</span><span>{l.amount}</span></div>
            ))}
            <div className="row small muted"><span>{t("Booking fee")}</span><span>none</span></div>
          </div>
          <div className="row" style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
            <strong>{t("Total")}</strong><strong style={{ fontSize: 26 }}>{summary.total}</strong>
          </div>
          <div className="notice" style={{ marginTop: 14 }}>
            <div className="small" style={{ fontWeight: 700, letterSpacing: "0.04em", marginBottom: 6 }}>{t("WHO GETS WHAT")}</div>
            {delivery.map(([to, count]) => (
              <div key={to} className="row" style={{ flexWrap: "nowrap" }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{to}</span>
                <strong style={{ color: "var(--accent)", whiteSpace: "nowrap" }}>{count === 1 ? "1 ticket" : `${count} tickets`}</strong>
              </div>
            ))}
          </div>
          <button type="submit" className="btn block" style={{ marginTop: 16 }} disabled={busy || expired}>
            {busy ? <><span className="spinner" aria-hidden="true" />{" "}{t("One moment…")}</> : summary.free ? t("Get my free tickets") : locked ? t("Return to payment") : t("Continue to payment")}
          </button>
          {error && <p className="error" role="alert">{error}</p>}
          {!summary.free && <p className="small muted" style={{ marginBottom: 0 }}>{t("Secure payment on Stripe. Card details never reach us.")}</p>}
        </section>
      </aside>
    </form>
  );
}
