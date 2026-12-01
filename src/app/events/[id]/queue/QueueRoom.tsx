"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Script from "next/script";
import Countdown from "@/components/Countdown";
import type { QueueStatus } from "@/lib/queue";
import { useT } from "@/components/LangProvider";

type TurnstileApi = { render: (el: HTMLElement, opts: { sitekey: string; callback: (t: string) => void }) => void };

export default function QueueRoom({ eventId, eventName, brandColor, turnstileSiteKey }: { eventId: string; eventName: string; brandColor: string | null; turnstileSiteKey?: string }) {
  const { t, lang } = useT();
  const [status, setStatus] = useState<QueueStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  const widget = useRef<HTMLDivElement>(null);
  const firstPosition = useRef<number | null>(null);

  const join = useCallback(async (token?: string) => {
    setError(null);
    const res = await fetch(`/api/queue/${eventId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ turnstileToken: token }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setError(data.error ?? t("Couldn't join the queue. Please try again.")); return; }
    setStatus(data); setJoined(true);
  }, [eventId]);

  // Bot check first (when it's set up), then join.
  useEffect(() => {
    if (!turnstileSiteKey) { join(); return; }
    const t = setInterval(() => {
      const api = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      if (api && widget.current && !widget.current.hasChildNodes()) {
        clearInterval(t);
        api.render(widget.current, { sitekey: turnstileSiteKey, callback: (token) => join(token) });
      }
    }, 300);
    return () => clearInterval(t);
  }, [join, turnstileSiteKey]);

  // Then check your place every 3 seconds.
  useEffect(() => {
    if (!joined) return;
    const t = setInterval(async () => {
      const res = await fetch(`/api/queue/${eventId}`, { cache: "no-store" });
      if (res.ok) setStatus(await res.json());
    }, 3000);
    return () => clearInterval(t);
  }, [joined, eventId]);

  useEffect(() => {
    if (status?.state === "admitted") { const t = setTimeout(() => (window.location.href = `/events/${eventId}`), 1500); return () => clearTimeout(t); }
  }, [status?.state, eventId]);

  if (status?.position && firstPosition.current === null) firstPosition.current = status.position;
  const done = status?.position && firstPosition.current ? 1 - status.ahead / Math.max(1, firstPosition.current - 1 || 1) : 0;
  const minutes = status && status.rate ? Math.max(1, Math.ceil(status.ahead / status.rate)) : null;

  return (
    <div className="stack" style={{ gap: 20 }}>
      {turnstileSiteKey && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />}
      <p className="small muted" style={{ margin: 0, fontWeight: 700, letterSpacing: "0.08em" }}>{t("QUEUE ·")}{" "}{eventName.toUpperCase()}</p>

      {!status && (
        <div className="card stack">
          <strong style={{ fontSize: 20 }}>{t("Checking you're a fan, not a bot…")}</strong>
          {turnstileSiteKey && <div ref={widget} />}
          {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
        </div>
      )}

      {status?.state === "early" && (
        <div className="queue-card" style={{ ["--brand" as string]: brandColor ?? "var(--amber)" }}>
          <h1 className="display" style={{ margin: 0 }}>{t("You're in the waiting room")}</h1>
          {status.opensAt && <Countdown to={status.opensAt} big />}
          <p style={{ margin: 0 }}>{t("When the sale opens,")}{" "}<strong>{t("everyone here gets a random place in line")}</strong>{t(". Refreshing or arriving first doesn't help, so bots don't either. Keep this page open.")}</p>
          <p className="small" style={{ margin: 0 }}>{status.waiting === 1 ? t("1 fan waiting") : t("{n} fans waiting", { n: status.waiting.toLocaleString(lang === "ro" ? "ro-RO" : "en-GB") })}</p>
        </div>
      )}

      {status?.state === "waiting" && (
        <div className="queue-card" style={{ ["--brand" as string]: brandColor ?? "var(--amber)" }}>
          <span className="small" style={{ fontWeight: 800, letterSpacing: "0.08em" }}>{t("YOUR PLACE IN LINE")}</span>
          <span className="display" style={{ fontSize: "clamp(64px, 14vw, 120px)" }} aria-live="polite">{status.ahead === 0 ? t("NEXT") : `#${(status.ahead + 1).toLocaleString(lang === "ro" ? "ro-RO" : "en-GB")}`}</span>
          <div className="countdown" aria-hidden="true" style={{ background: "rgba(11,11,15,.2)" }}><span style={{ width: `${Math.max(3, done * 100)}%`, background: "var(--accent-ink)" }} /></div>
          <p style={{ margin: 0, fontWeight: 700 }}>
            {status.ahead === 1 ? t("1 person ahead of you") : t("{n} people ahead of you", { n: status.ahead.toLocaleString(lang === "ro" ? "ro-RO" : "en-GB") })}{minutes ? ` · ${t("about {n} min", { n: minutes })}` : ""}
          </p>
          <p className="small" style={{ margin: 0 }}>{t("We let {n} fans in every minute. When it's your turn you get 10 minutes to choose and pay. Don't refresh: you keep your place.", { n: status.rate.toLocaleString(lang === "ro" ? "ro-RO" : "en-GB") })}</p>
        </div>
      )}

      {status?.state === "admitted" && (
        <div className="queue-card" style={{ ["--brand" as string]: "var(--accent)" }}>
          <h1 className="display" style={{ margin: 0 }}>{t("It's your turn!")}</h1>
          <p style={{ margin: 0 }}>{t("You have 10 minutes to choose your tickets. Taking you there now…")}</p>
          <a className="btn" href={`/events/${eventId}`} style={{ background: "var(--accent-ink)", color: "var(--accent)" }}>{t("Choose tickets")}</a>
        </div>
      )}

      {status?.state === "expired" && (
        <div className="card stack">
          <strong style={{ fontSize: 20 }}>{t("Your turn ended")}</strong>
          <span className="muted">{t("You didn't buy in time, so your place went to the next fan.")}</span>
          <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={() => join()}>{t("Join again")}</button>
        </div>
      )}

      {(status?.state === "sold_out" || status?.state === "done") && (
        <div className="card stack">
          <strong style={{ fontSize: 20 }}>{status.state === "sold_out" ? t("Sold out") : t("You're done")}</strong>
          <span className="muted">{status.state === "sold_out" ? t("Every ticket has gone. Fans can still resell at face value, so check the event page.") : t("Your turn is over.")}</span>
          <a className="btn ghost" href={`/events/${eventId}`} style={{ alignSelf: "flex-start" }}>{t("Back to the event")}</a>
        </div>
      )}
      {status && error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
