import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/db";
import { getOrder, getOrderTickets } from "@/lib/inventory";
import { money } from "@/lib/money";
import { eventDate } from "@/lib/dates";
import SiteHeader, { SiteFooter } from "@/components/SiteHeader";
import AutoRefresh from "@/components/AutoRefresh";
import { getT } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your order", robots: { index: false } };

// The order id is a random UUID, so the link works like a private key. It shows the
// order's status and who each ticket went to; the QR codes themselves are only in
// the signed-in ticket wallet of each holder.
export default async function OrderPage({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ paid?: string; cancelled?: string }> }) {
  const { t: tt, lang } = await getT();
  const { id } = await params;
  const { paid, cancelled } = await searchParams;
  if (!isUuid(id)) notFound();
  const order = await getOrder(id);
  if (!order) notFound();

  let body: React.ReactNode;
  if (order.status === "pending" && paid) {
    body = (
      <div className="card">
        <AutoRefresh seconds={2} />
        <span className="spinner" aria-hidden="true" style={{ display: "inline-block", borderTopColor: "var(--accent)" }} />{" "}{tt("Payment received. Issuing your tickets…")}
      </div>
    );
  } else if (order.status === "pending") {
    const minutes = Math.max(0, Math.ceil((new Date(order.expiresAt).getTime() - Date.now()) / 60000));
    body = (
      <div className="card stack">
        {cancelled && <strong>{tt("Payment wasn't completed.")}</strong>}
        <span>{minutes === 1 ? tt("Your tickets are held for about 1 more minute.") : tt("Your tickets are held for about {n} more minutes.", { n: minutes })}</span>
        {order.checkoutUrl && <a className="btn" href={order.checkoutUrl} style={{ alignSelf: "flex-start" }}>{tt("Return to payment")}</a>}
        {!order.checkoutUrl && order.kind === "primary" && <Link className="btn" href={`/checkout/${order.id}`} style={{ alignSelf: "flex-start" }}>{tt("Finish your details")}</Link>}
      </div>
    );
  } else if (order.status === "expired") {
    body = <div className="card">{tt("Your hold ended and the tickets went back on sale. You weren't charged.")}</div>;
  } else if (order.status === "refunded") {
    body = (
      <div className="card">
        {tt("Your payment arrived after the hold ended and the tickets were gone, so we refunded {amount} in full.", { amount: money(order.totalCents, order.currency) })}
      </div>
    );
  } else {
    const tickets = await getOrderTickets(order.id);
    body = (
      <div className="stack" style={{ gap: 16 }}>
        <section className="timer" style={{ padding: 28 }}>
          <strong className="display" style={{ fontSize: 40 }}>{tt("You're going!")}</strong>
          <p style={{ margin: "8px 0 0" }}>
            {order.totalCents === 0 ? tt("Your free tickets are confirmed.") : `Paid ${money(order.totalCents, order.currency)}.`} Each person gets their ticket by email.
          </p>
        </section>
        <div className="card stack">
          {tickets.map((t) => (
            <div key={t.id} className="row" style={{ borderBottom: "1px solid var(--line)", paddingBottom: 10 }}>
              <span><strong>{t.holder_name}</strong> <span className="muted">· {t.type_name}</span></span>
              <span className="small muted">{tt("Sent to")}{" "}{t.holder_email}</span>
            </div>
          ))}
          <p className="small muted" style={{ margin: 0 }}>{tt("To see a QR code, sign in with the email the ticket was sent to.")}</p>
          <Link href="/account" className="btn" style={{ alignSelf: "flex-start" }}>{tt("Open my wallet")}</Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <SiteHeader />
      <main className="wrap page" style={{ maxWidth: 760 }}>
        <h1 className="display">{order.eventName}</h1>
        <p className="muted">{eventDate(order.startsAt, lang)} · {order.venue}{order.city ? `, ${order.city}` : ""}</p>
        {body}
      </main>
      <SiteFooter />
    </>
  );
}
