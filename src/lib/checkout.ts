// Sends a held order to payment: Stripe Checkout, or straight to "paid" for free tickets.
import { getOrder, getOrderItems, attachCheckout, confirmPayment, type OrderView } from "./inventory";
import { createCheckoutSession, type LineItem } from "./stripe";
import { sendTicketEmails } from "./notify";

export class PaymentSetupError extends Error {}

export async function startPayment(order: OrderView, baseUrl: string): Promise<string> {
  if (order.checkoutUrl) return order.checkoutUrl; // a retry: same Stripe page

  if (order.totalCents === 0) {
    const outcome = await confirmPayment(order.id, `free-${order.id}`);
    if (outcome === "paid") await sendTicketEmails(order.id, baseUrl);
    return `/orders/${order.id}`;
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    throw new PaymentSetupError("Payments aren't switched on yet: the site owner needs to add the Stripe test key.");
  }
  let items: LineItem[];
  if (order.kind === "resale") {
    items = [{ name: `${order.eventName} · resale ticket for ${order.holderName}`, unitAmountCents: order.totalCents, currency: order.currency, quantity: 1 }];
  } else {
    items = (await getOrderItems(order.id)).map((i) => ({
      name: `${order.eventName} · ${i.name}`, unitAmountCents: i.unitPriceCents, currency: order.currency, quantity: i.quantity,
    }));
  }
  const session = await createCheckoutSession({ orderId: order.id, email: order.email ?? "", items, baseUrl });
  await attachCheckout(order.id, session.id, session.url);
  // If two requests raced, use whichever session was stored first.
  const fresh = await getOrder(order.id);
  return fresh?.checkoutUrl ?? session.url;
}
