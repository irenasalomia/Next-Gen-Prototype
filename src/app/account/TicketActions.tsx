"use client";

import { readJson } from "@/lib/http";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/LangProvider";

type Props = {
  ticketId: string; status: string; code: string;
  canTransfer: boolean; canResell: boolean;
  faceValueCents: number; faceValue: string; currency: string;
  transfer: { toName: string; toEmail: string; token: string } | null;
  listingPrice: string | null; listingHeld: boolean;
};

export default function TicketActions(p: Props) {
  const { t } = useT();
  const router = useRouter();
  const [panel, setPanel] = useState<"none" | "transfer" | "resell" | "wallet">("none");
  const [toName, setToName] = useState("");
  const [toEmail, setToEmail] = useState("");
  const [price, setPrice] = useState((p.faceValueCents / 100).toFixed(p.faceValueCents % 100 ? 2 : 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demoLink, setDemoLink] = useState<string | null>(null);

  async function call(url: string, method: "POST" | "DELETE", body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error ?? t("That didn't work. Please try again."));
      if (data.demoLink) setDemoLink(data.demoLink);
      setPanel("none");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {p.status === "valid" && (
        <div className="grid-2" style={{ padding: "16px 16px 0", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
          <button type="button" className="btn small ghost" onClick={() => setPanel(panel === "wallet" ? "none" : "wallet")}>{t("Apple Wallet")}</button>
          <button type="button" className="btn small ghost" onClick={() => setPanel(panel === "wallet" ? "none" : "wallet")}>{t("Google Wallet")}</button>
        </div>
      )}
      {panel === "wallet" && (
        <p className="notice" style={{ margin: "12px 16px 0" }}>
          {t("Wallet passes are switched off in this prototype: they need Apple and Google developer accounts to sign them. Until then, open this page at the gate and show the live code.")}
        </p>
      )}

      {p.transfer && (
        <div className="notice" style={{ margin: "16px 16px 0", borderColor: "var(--violet)" }}>
          <strong style={{ color: "#c9b8ff" }}>{t("Sent to {name}", { name: p.transfer.toName })}</strong>
          <p style={{ margin: "4px 0" }}>{t("Waiting for them to accept at {email}. This QR code no longer works; theirs will carry their name.", { email: p.transfer.toEmail })}</p>
          {demoLink && <p className="small" style={{ margin: "4px 0", wordBreak: "break-all" }}>{t("Demo mode (no email service): send them")}{" "}<a href={demoLink}>{t("this link")}</a>.</p>}
          <button type="button" className="linkbtn" disabled={busy} onClick={() => call(`/api/tickets/${p.ticketId}/transfer`, "DELETE")}>{t("Cancel transfer")}</button>
        </div>
      )}

      {p.listingPrice && (
        <div className="notice" style={{ margin: "16px 16px 0", borderColor: "var(--violet)" }}>
          <strong style={{ color: "#c9b8ff" }}>{t("Listed for resale at {price}", { price: p.listingPrice })}</strong>
          <p style={{ margin: "4px 0" }}>
            {p.listingHeld ? t("Someone is paying for it right now.") : t("When a fan buys it, they get a new ticket in their name and you're paid.")} {t("This QR code is paused while it's listed.")}
          </p>
          {!p.listingHeld && <button type="button" className="linkbtn" disabled={busy} onClick={() => call(`/api/tickets/${p.ticketId}/resale`, "DELETE")}>{t("Take it off sale")}</button>}
        </div>
      )}

      {panel === "transfer" && (
        <form className="card stack" style={{ margin: "16px 16px 0", background: "var(--bg)" }}
          onSubmit={(e) => { e.preventDefault(); call(`/api/tickets/${p.ticketId}/transfer`, "POST", { toName, toEmail }); }}>
          <strong>{t("Transfer this ticket")}</strong>
          <span className="small muted">{t("Free. Their name goes on the ticket and your QR code stops working.")}</span>
          <div>
            <label className="field" htmlFor={`tn-${p.ticketId}`}>{t("Their full name")}</label>
            <input id={`tn-${p.ticketId}`} className="input" required minLength={2} maxLength={80} value={toName} onChange={(e) => setToName(e.target.value)} />
          </div>
          <div>
            <label className="field" htmlFor={`te-${p.ticketId}`}>{t("Their email")}</label>
            <input id={`te-${p.ticketId}`} className="input" type="email" required value={toEmail} onChange={(e) => setToEmail(e.target.value)} />
          </div>
          <div className="row" style={{ justifyContent: "flex-start" }}>
            <button type="submit" className="btn small" disabled={busy}>{t("Transfer")}</button>
            <button type="button" className="linkbtn" onClick={() => setPanel("none")}>{t("Cancel")}</button>
          </div>
        </form>
      )}

      {panel === "resell" && (
        <form className="card stack" style={{ margin: "16px 16px 0", background: "var(--bg)" }}
          onSubmit={(e) => { e.preventDefault(); call(`/api/tickets/${p.ticketId}/resale`, "POST", { priceCents: Math.round(Number(price) * 100) }); }}>
          <strong>{t("Resell to another fan")}</strong>
          <span className="small muted">{t("Up to what you paid ({price}). The buyer gets a new ticket in their name.", { price: p.faceValue })}</span>
          <div>
            <label className="field" htmlFor={`rp-${p.ticketId}`}>{t("Your price ({currency})", { currency: p.currency })}</label>
            <input id={`rp-${p.ticketId}`} className="input" type="number" min="1" step="0.01" max={p.faceValueCents / 100} required value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div className="row" style={{ justifyContent: "flex-start" }}>
            <button type="submit" className="btn small" disabled={busy}>{t("List it")}</button>
            <button type="button" className="linkbtn" onClick={() => setPanel("none")}>{t("Cancel")}</button>
          </div>
        </form>
      )}

      {error && <p className="error" role="alert" style={{ margin: "12px 16px 0" }}>{error}</p>}

      <div className="ticket-foot">
        <span className="small muted mono">{p.code}</span>
        <div className="row" style={{ gap: 8 }}>
          {p.canResell && panel === "none" && <button type="button" className="btn small ghost" onClick={() => setPanel("resell")}>{t("Resell")}</button>}
          {p.canTransfer && panel === "none" && <button type="button" className="btn small ghost" onClick={() => setPanel("transfer")}>{t("Transfer →")}</button>}
        </div>
      </div>
    </div>
  );
}
