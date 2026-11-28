import Link from "next/link";
import QRCode from "qrcode";
import { requireUser } from "@/lib/auth";
import { walletTickets } from "@/lib/inventory";
import { makeTicketCode } from "@/lib/qr";
import { money } from "@/lib/money";
import { eventDate } from "@/lib/dates";
import SiteHeader, { SiteFooter } from "@/components/SiteHeader";
import TicketActions from "./TicketActions";

export const dynamic = "force-dynamic";
export const metadata = { title: "My tickets", robots: { index: false } };

export default async function TicketsPage() {
  const user = await requireUser("/tickets");
  const secret = process.env.QR_SECRET;
  if (!secret) throw new Error("QR_SECRET is not set");
  const tickets = await walletTickets(user.email);
  const mine = tickets.filter((t) => t.mine);
  const forOthers = tickets.filter((t) => !t.mine);

  const withQr = await Promise.all(
    mine.map(async (t) => ({
      ...t,
      // Only a valid ticket shows a working code. Pending transfers and listings hide it.
      svg: t.status === "valid" || t.status === "used"
        ? await QRCode.toString(makeTicketCode(t.id, secret), { type: "svg", errorCorrectionLevel: "M", margin: 0 })
        : null,
    })),
  );

  return (
    <>
      <SiteHeader current="tickets" />
      <main className="wrap page">
        <h1 className="display">My tickets</h1>
        <p className="muted">Signed in as {user.email}. Turn your screen brightness up at the gate. Each code works once.</p>

        {mine.length === 0 && (
          <div className="card stack">
            <span>No tickets in your name yet.</span>
            <Link href="/" className="btn" style={{ alignSelf: "flex-start" }}>Find an event</Link>
          </div>
        )}

        <div className="grid-cards" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", alignItems: "start" }}>
          {withQr.map((t) => (
            <article key={t.id} className={`ticket ${t.status === "transfer_pending" || t.status === "listed" ? "pending" : ""} ${t.status === "used" ? "used" : ""}`}>
              <div className="band">
                <span className="display" style={{ fontSize: 20 }}>{t.eventName}</span>
                <span className="badge">{t.typeName}</span>
              </div>
              <div style={{ padding: "16px 18px 0" }} className="stack">
                <span className="small muted" style={{ fontWeight: 600 }}>NAME ON TICKET</span>
                <strong style={{ fontSize: 22, marginTop: -8 }}>{t.holderName}</strong>
                <span className="small muted" style={{ marginTop: -8 }}>{eventDate(t.startsAt)} · {t.venue}</span>
              </div>
              {t.svg && (
                // The SVG is generated on our server by the qrcode library from our own data.
                <div className="qr" role="img" aria-label={`Entry QR code for ${t.holderName}`} dangerouslySetInnerHTML={{ __html: t.svg }} />
              )}
              {t.status === "used" && <p className="small muted" style={{ textAlign: "center" }}>Already scanned at the gate</p>}
              <TicketActions
                ticketId={t.id}
                status={t.status}
                code={`TICKET ${t.id.slice(0, 8).toUpperCase()}`}
                canTransfer={t.allowTransfers && t.status === "valid"}
                canResell={t.allowResale && t.eventOnSale && t.status === "valid"}
                faceValueCents={t.faceValueCents}
                faceValue={money(t.faceValueCents, t.currency)}
                currency={t.currency}
                transfer={t.transfer}
                listingPrice={t.listingPriceCents !== null ? money(t.listingPriceCents, t.currency) : null}
                listingHeld={t.listingHeld}
              />
            </article>
          ))}
        </div>

        {forOthers.length > 0 && (
          <>
            <h2 className="display">Tickets you bought for others</h2>
            <div className="card stack">
              {forOthers.map((t) => (
                <div key={t.id} className="row" style={{ borderBottom: "1px solid var(--line)", paddingBottom: 10 }}>
                  <span><strong>{t.holderName}</strong> <span className="muted">· {t.eventName} · {t.typeName}</span></span>
                  <span className="small muted">Sent to {t.holderEmail}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
