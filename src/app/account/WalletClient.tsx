"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { liveCode, STEP_SECONDS } from "@/lib/live-code";
import TicketActions from "./TicketActions";
import { useT } from "@/components/LangProvider";

export type WalletItem = {
  id: string; eventName: string; typeName: string; holderName: string; when: string; venue: string; status: string;
  brandColor: string | null; key: string | null; ref: string;
  canTransfer: boolean; canResell: boolean; faceValueCents: number; faceValue: string; currency: string;
  transfer: { toName: string; toEmail: string; token: string } | null; listingPrice: string | null; listingHeld: boolean;
};

const STATUS_NOTE: Record<string, string> = {
  used: "Scanned at the gate",
  transfer_pending: "Being transferred",
  listed: "Listed for resale",
};

export default function WalletClient({ tickets }: { tickets: WalletItem[] }) {
  const { t: tt } = useT();
  const [selected, setSelected] = useState(tickets[0]?.id ?? null);
  const t = tickets.find((x) => x.id === selected) ?? null;
  return (
    <div className="wallet">
      <div className="wallet-list" role="list">
        {tickets.map((x) => (
          <button key={x.id} type="button" role="listitem" className="wallet-card" aria-pressed={x.id === selected}
            onClick={() => setSelected(x.id)} style={{ ["--brand" as string]: x.brandColor ?? "var(--accent)" }}>
            <span className="wallet-band">
              <strong className="display">{x.eventName}</strong>
              <span className="badge">{x.typeName}</span>
            </span>
            <span className="wallet-info">
              <span className="small muted label">{tt("NAME ON TICKET")}</span>
              <strong>{x.holderName}</strong>
              <span className="small soft">{x.when}</span>
              <span className={`small ${STATUS_NOTE[x.status] ? "muted" : "lime"}`}>{(STATUS_NOTE[x.status] && tt(STATUS_NOTE[x.status])) ?? (x.id === selected ? tt("Showing live code") : tt("Show live code"))}</span>
            </span>
          </button>
        ))}
      </div>
      {t && <LivePanel key={t.id} t={t} />}
    </div>
  );
}

function LivePanel({ t }: { t: WalletItem }) {
  const { t: tt, lang } = useT();
  const [now, setNow] = useState(() => Date.now());
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const window_ = Math.floor(now / 1000 / STEP_SECONDS);
  const secondsLeft = STEP_SECONDS - (Math.floor(now / 1000) % STEP_SECONDS);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  // A new code every 10 seconds, made on this device.
  useEffect(() => {
    if (!t.key || t.status !== "valid") return;
    let live = true;
    liveCode(t.id, t.key, window_ * STEP_SECONDS * 1000)
      .then((code) => QRCode.toString(code, { type: "svg", errorCorrectionLevel: "M", margin: 0 }))
      .then((s) => { if (live) setSvg(s); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [t.id, t.key, t.status, window_]);

  const clock = useMemo(() => new Date(now).toLocaleTimeString(lang === "ro" ? "ro-RO" : "en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" }), [now, lang]);

  return (
    <aside className="live-panel" aria-label={`Live ticket for ${t.holderName}`} style={{ ["--brand" as string]: t.brandColor ?? "var(--accent)" }}>
      <div className="wallet-band">
        <strong className="display">{t.eventName}</strong>
        <span className="badge">{t.typeName}</span>
      </div>
      <div className="live-body">
        <div className="row" style={{ alignItems: "baseline" }}>
          <strong style={{ fontSize: 20 }}>{t.holderName}</strong>
          <span className="live-clock" aria-label={tt("Live clock")}>{clock}</span>
        </div>
        {t.status === "valid" ? (
          <>
            <div className="live-qr" role="img" aria-label={tt("Entry code. It changes every 10 seconds.")}>
              {/* The SVG is made on this device by the qrcode library from our own code string. */}
              {svg ? <div dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="qr-wait">{failed ? tt("This browser can't make the code. Try Chrome or Safari.") : tt("Loading code…")}</div>}
              <span className="sweep" aria-hidden="true" />
            </div>
            <div className="countdown" aria-hidden="true"><span style={{ width: `${(secondsLeft / STEP_SECONDS) * 100}%` }} /></div>
            <p className="small soft" style={{ margin: 0, textAlign: "center" }}>{tt("New code in")}{" "}{secondsLeft}s · a screenshot won&apos;t get in</p>
          </>
        ) : (
          <p className="notice" style={{ margin: 0 }}>{(STATUS_NOTE[t.status] && tt(STATUS_NOTE[t.status])) ?? tt("This ticket can't be used right now.")}</p>
        )}
        <p className="small muted" style={{ margin: 0 }}>{t.when} · {t.venue} · <span className="mono">{t.ref}</span></p>
      </div>
      <div style={{ paddingBottom: 16 }}>
        <TicketActions ticketId={t.id} status={t.status} code={t.ref} canTransfer={t.canTransfer} canResell={t.canResell}
          faceValueCents={t.faceValueCents} faceValue={t.faceValue} currency={t.currency} transfer={t.transfer}
          listingPrice={t.listingPrice} listingHeld={t.listingHeld} />
      </div>
    </aside>
  );
}
