"use client";

import { readJson } from "@/lib/http";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  ticketId: string; status: string; code: string;
  canTransfer: boolean; canResell: boolean;
  faceValueCents: number; faceValue: string; currency: string;
  transfer: { toName: string; toEmail: string; token: string } | null;
  listingPrice: string | null; listingHeld: boolean;
};

export default function TicketActions(p: Props) {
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
      if (!res.ok) throw new Error(data.error ?? "That didn't work. Please try again.");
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
        <div className="grid-2" style={{ padding: "16px 16px 0", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
          <button type="button" className="btn small ghost" onClick={() => setPanel(panel === "wallet" ? "none" : "wallet")}>Apple Wallet</button>
          <button type="button" className="btn small ghost" onClick={() => setPanel(panel === "wallet" ? "none" : "wallet")}>Google Wallet</button>
          <button type="button" className="btn small ghost" onClick={() => window.print()}>Print</button>
        </div>
      )}
      {panel === "wallet" && (
        <p className="notice" style={{ margin: "12px 16px 0" }}>
          Wallet passes are switched off in this prototype: they need Apple and Google developer accounts to sign them. Until then, print the ticket or show this page at the gate.
        </p>
      )}

      {p.transfer && (
        <div className="notice" style={{ margin: "16px 16px 0", borderColor: "var(--violet)" }}>
          <strong style={{ color: "#c9b8ff" }}>Sent to {p.transfer.toName}</strong>
          <p style={{ margin: "4px 0" }}>Waiting for them to accept at {p.transfer.toEmail}. This QR code no longer works; theirs will carry their name.</p>
          {demoLink && <p className="small" style={{ margin: "4px 0", wordBreak: "break-all" }}>Demo mode (no email service): send them <a href={demoLink}>this link</a>.</p>}
          <button type="button" className="linkbtn" disabled={busy} onClick={() => call(`/api/tickets/${p.ticketId}/transfer`, "DELETE")}>Cancel transfer</button>
        </div>
      )}

      {p.listingPrice && (
        <div className="notice" style={{ margin: "16px 16px 0", borderColor: "var(--violet)" }}>
          <strong style={{ color: "#c9b8ff" }}>Listed for resale at {p.listingPrice}</strong>
          <p style={{ margin: "4px 0" }}>
            {p.listingHeld ? "Someone is paying for it right now." : "When a fan buys it, they get a new ticket in their name and you're paid."} This QR code is paused while it's listed.
          </p>
          {!p.listingHeld && <button type="button" className="linkbtn" disabled={busy} onClick={() => call(`/api/tickets/${p.ticketId}/resale`, "DELETE")}>Take it off sale</button>}
        </div>
      )}

      {panel === "transfer" && (
        <form className="card stack" style={{ margin: "16px 16px 0", background: "var(--bg)" }}
          onSubmit={(e) => { e.preventDefault(); call(`/api/tickets/${p.ticketId}/transfer`, "POST", { toName, toEmail }); }}>
          <strong>Transfer this ticket</strong>
          <span className="small muted">Free. Their name goes on the ticket and your QR code stops working.</span>
          <div>
            <label className="field" htmlFor={`tn-${p.ticketId}`}>Their full name</label>
            <input id={`tn-${p.ticketId}`} className="input" required minLength={2} maxLength={80} value={toName} onChange={(e) => setToName(e.target.value)} />
          </div>
          <div>
            <label className="field" htmlFor={`te-${p.ticketId}`}>Their email</label>
            <input id={`te-${p.ticketId}`} className="input" type="email" required value={toEmail} onChange={(e) => setToEmail(e.target.value)} />
          </div>
          <div className="row" style={{ justifyContent: "flex-start" }}>
            <button type="submit" className="btn small" disabled={busy}>Transfer</button>
            <button type="button" className="linkbtn" onClick={() => setPanel("none")}>Cancel</button>
          </div>
        </form>
      )}

      {panel === "resell" && (
        <form className="card stack" style={{ margin: "16px 16px 0", background: "var(--bg)" }}
          onSubmit={(e) => { e.preventDefault(); call(`/api/tickets/${p.ticketId}/resale`, "POST", { priceCents: Math.round(Number(price) * 100) }); }}>
          <strong>Resell to another fan</strong>
          <span className="small muted">Up to what you paid ({p.faceValue}). The buyer gets a new ticket in their name.</span>
          <div>
            <label className="field" htmlFor={`rp-${p.ticketId}`}>Your price ({p.currency})</label>
            <input id={`rp-${p.ticketId}`} className="input" type="number" min="1" step="0.01" max={p.faceValueCents / 100} required value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div className="row" style={{ justifyContent: "flex-start" }}>
            <button type="submit" className="btn small" disabled={busy}>List it</button>
            <button type="button" className="linkbtn" onClick={() => setPanel("none")}>Cancel</button>
          </div>
        </form>
      )}

      {error && <p className="error" role="alert" style={{ margin: "12px 16px 0" }}>{error}</p>}

      <div className="ticket-foot">
        <span className="small muted mono">{p.code}</span>
        <div className="row" style={{ gap: 8 }}>
          {p.canResell && panel === "none" && <button type="button" className="btn small ghost" onClick={() => setPanel("resell")}>Resell</button>}
          {p.canTransfer && panel === "none" && <button type="button" className="btn small ghost" onClick={() => setPanel("transfer")}>Transfer →</button>}
        </div>
      </div>
    </div>
  );
}
