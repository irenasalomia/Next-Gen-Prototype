import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { getOrder, getTickets } from "@/lib/inventory";
import { makeTicketCode } from "@/lib/qr";
import { eventDate, money } from "@/lib/format";
import AutoRefresh from "@/components/AutoRefresh";

export const dynamic = "force-dynamic"; // always live: order status changes
export const metadata = { robots: { index: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The order ID is a random UUID (122 bits), so the link works like a private key.
// Production would add login or an emailed magic link on top.
export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string; cancelled?: string }>;
}) {
  const { id } = await params;
  const { paid, cancelled } = await searchParams;
  if (!UUID.test(id)) notFound();
  const order = await getOrder(id);
  if (!order) notFound();

  const header = (
    <>
      <h1>{order.event_name}</h1>
      <p className="muted">{order.venue} · {eventDate(order.starts_at)}</p>
    </>
  );

  if (order.status === "pending") {
    if (paid) {
      // Back from Stripe, but the webhook may not have arrived yet.
      return (
        <>
          {header}
          <AutoRefresh seconds={2} />
          <div className="card">Payment received. Issuing your tickets…</div>
        </>
      );
    }
    const minutesLeft = Math.max(0, Math.ceil((new Date(order.expires_at).getTime() - Date.now()) / 60000));
    return (
      <>
        {header}
        <div className="card">
          {cancelled ? <p>Payment wasn't completed.</p> : null}
          <p>Your tickets are held for about {minutesLeft} more minute{minutesLeft === 1 ? "" : "s"}.</p>
          {order.checkout_url && <a href={order.checkout_url}>Return to payment</a>}
        </div>
      </>
    );
  }

  if (order.status === "expired") {
    return (
      <>
        {header}
        <div className="card">Your hold expired and the tickets went back on sale. You weren't charged.</div>
      </>
    );
  }

  if (order.status === "refunded") {
    return (
      <>
        {header}
        <div className="card">
          Your payment arrived after the hold expired and the tickets had sold out, so we refunded{" "}
          {money(order.total_cents, order.currency)} in full.
        </div>
      </>
    );
  }

  // Paid: show the tickets.
  const secret = process.env.QR_SECRET;
  if (!secret) throw new Error("QR_SECRET is not set");
  const tickets = await getTickets(order.id);
  const withQr = await Promise.all(
    tickets.map(async (t) => ({
      ...t,
      svg: await QRCode.toString(makeTicketCode(t.id, secret), {
        type: "svg",
        errorCorrectionLevel: "M",
        margin: 0,
      }),
    })),
  );

  return (
    <>
      {header}
      <p>
        Paid {money(order.total_cents, order.currency)} · {tickets.length} ticket{tickets.length === 1 ? "" : "s"}.
        Show the QR code at the entrance. Each code works once.
      </p>
      <div className="tickets">
        {withQr.map((t) => (
          <div key={t.id} className={`card ticket ${t.status === "used" ? "used" : ""}`}>
            <strong>{t.holder_name}</strong>
            <div className="muted">{t.type_name}</div>
            {/* SVG is generated on our server by the qrcode library from our own data. */}
            <div className="qr" dangerouslySetInnerHTML={{ __html: t.svg }} />
            <div className="muted" style={{ fontSize: 12 }}>
              {t.status === "used" ? "Already scanned" : `Ticket ${t.id.slice(0, 8).toUpperCase()}`}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
