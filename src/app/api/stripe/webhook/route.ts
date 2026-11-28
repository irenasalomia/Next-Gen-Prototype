// POST /api/stripe/webhook — the ONLY place an order can become paid.
// Stripe signs every webhook; anything without a valid signature is rejected.
import { NextResponse } from "next/server";
import { verifyWebhook, refundPayment } from "@/lib/stripe";
import { confirmPayment } from "@/lib/inventory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });

  const raw = await req.text(); // must be the exact bytes Stripe signed
  let event: any;
  try {
    event = verifyWebhook(raw, req.headers.get("stripe-signature"), secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const session = event.data.object;
    const orderId: string | undefined = session.metadata?.order_id;
    if (!orderId || session.payment_status !== "paid") {
      return NextResponse.json({ received: true }); // nothing to do (e.g. delayed payment method)
    }

    const outcome = await confirmPayment(orderId, event.id);
    if (outcome === "refund_needed" && session.payment_intent) {
      // Paid after the hold expired and the event sold out meanwhile: give the money back.
      await refundPayment(session.payment_intent, orderId);
    }
    return NextResponse.json({ received: true, outcome });
  }

  // Other event types are acknowledged so Stripe stops retrying them.
  return NextResponse.json({ received: true });
}
