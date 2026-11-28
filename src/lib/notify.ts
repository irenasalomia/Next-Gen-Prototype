// Emails after a purchase: each ticket holder is told their ticket is ready.
import { getOrder, getOrderTickets } from "./inventory";
import { sendEmail } from "./mail";

export async function sendTicketEmails(orderId: string, baseUrl: string) {
  const order = await getOrder(orderId);
  if (!order) return;
  const tickets = await getOrderTickets(orderId);
  const byEmail = new Map<string, string[]>();
  for (const t of tickets) byEmail.set(t.holder_email, [...(byEmail.get(t.holder_email) ?? []), t.holder_name]);

  for (const [email, names] of byEmail) {
    await sendEmail(
      email,
      `Your tickets for ${order.eventName}`,
      [
        `${names.length === 1 ? "A ticket" : `${names.length} tickets`} for ${order.eventName} ${names.length === 1 ? "is" : "are"} ready: ${names.join(", ")}.`,
        `Sign in with this email address to see the QR code${names.length === 1 ? "" : "s"}, add ${names.length === 1 ? "it" : "them"} to your phone, or transfer a ticket.`,
      ],
      { url: `${baseUrl}/tickets`, label: "Open my tickets" },
    );
  }
  if (order.email && !byEmail.has(order.email)) {
    await sendEmail(order.email, `Receipt: ${order.eventName}`, [
      `Thanks for your order. ${tickets.length} ticket${tickets.length === 1 ? " was" : "s were"} sent to the people you named.`,
    ]);
  }
}
