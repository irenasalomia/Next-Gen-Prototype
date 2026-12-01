import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isUuid } from "@/lib/db";
import { getOrder, getOrderItems } from "@/lib/inventory";
import { requireFan } from "@/lib/auth";
import { money } from "@/lib/money";
import { eventDate } from "@/lib/dates";
import SiteHeader, { SiteFooter } from "@/components/SiteHeader";
import DetailsForm from "./DetailsForm";
import { getT } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your details", robots: { index: false } };

export default async function CheckoutPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { t, lang } = await getT();
  const { orderId } = await params;
  if (!isUuid(orderId)) notFound();
  // Buying needs an account: tickets and the receipt go to the signed-in email.
  const user = await requireFan(`/checkout/${orderId}`);
  const order = await getOrder(orderId);
  if (!order || order.kind !== "primary") notFound();
  if (order.status !== "pending") redirect(`/orders/${orderId}`);

  const items = await getOrderItems(orderId);
  const lines = items.map((i) => ({ ticketTypeId: i.ticketTypeId, name: i.name, quantity: i.quantity, holderNames: i.holderNames, holderEmails: i.holderEmails }));

  return (
    <>
      <SiteHeader />
      <main className="wrap page">
        <ol aria-label={t("Checkout steps")} className="row small" style={{ listStyle: "none", padding: 0, margin: "0 0 8px", justifyContent: "flex-start", gap: 20, fontWeight: 600 }}>
          <li className="muted">1 {t("Tickets")}</li>
          <li aria-current="step" style={{ color: "var(--accent)" }}>2 {t("Details")}</li>
          <li className="muted">3 {t("Payment")}</li>
        </ol>
        <Link href={`/events/${order.eventId}`} className="small" style={{ fontWeight: 700 }}>{t("← Change tickets")}</Link>
        <h1 className="display">{t("Your details")}</h1>

        <DetailsForm
          orderId={orderId}
          expiresAt={new Date(order.expiresAt).toISOString()}
          accountEmail={user.email}
          accountName={user.name ?? ""}
          items={lines}
          locked={!!order.checkoutUrl}
          summary={{
            eventName: order.eventName,
            when: `${eventDate(order.startsAt, lang)} · ${order.venue}`,
            lines: items.map((i) => ({ label: `${i.name} × ${i.quantity}`, amount: money(i.unitPriceCents * i.quantity, order.currency) })),
            total: money(order.totalCents, order.currency),
            free: order.totalCents === 0,
          }}
        />
      </main>
      <SiteFooter />
    </>
  );
}
