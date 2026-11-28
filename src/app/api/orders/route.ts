// POST /api/orders — the buy step.
// Order of checks: rate limit → validate → bot check → reserve stock → Stripe Checkout.
import { NextResponse } from "next/server";
import { buyRequestSchema } from "@/lib/validation";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";
import {
  reserveTickets, expireHolds, getOrder, getOrderLineItems, attachCheckout,
} from "@/lib/inventory";
import { createCheckoutSession } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MESSAGES = {
  SOLD_OUT: "Sorry, there aren't enough tickets left for that selection.",
  NOT_ON_SALE: "This event isn't on sale right now.",
  BAD_REQUEST: "Something in your order isn't valid. Please check and try again.",
} as const;

export async function POST(req: Request) {
  const ip = clientIp(req.headers);
  if (!rateLimit(`buy:${ip}`, 10, 60_000)) {
    return NextResponse.json({ error: "Too many attempts. Please wait a minute." }, { status: 429 });
  }

  const parsed = buyRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? MESSAGES.BAD_REQUEST },
      { status: 400 },
    );
  }
  const body = parsed.data;

  if (!(await verifyTurnstile(body.turnstileToken, ip))) {
    return NextResponse.json({ error: "Please complete the verification and try again." }, { status: 403 });
  }

  let result = await reserveTickets(body.eventId, body.email, body.idempotencyKey, body.items);

  // Sold out? Maybe expired holds are still counted. Free them and try once more.
  if (!result.ok && result.reason === "SOLD_OUT") {
    if ((await expireHolds()) > 0) {
      result = await reserveTickets(body.eventId, body.email, body.idempotencyKey, body.items);
    }
  }
  if (!result.ok) {
    return NextResponse.json({ error: MESSAGES[result.reason] }, { status: result.reason === "SOLD_OUT" ? 409 : 400 });
  }

  const order = await getOrder(result.orderId);
  if (!order) return NextResponse.json({ error: MESSAGES.BAD_REQUEST }, { status: 500 });

  // A retry of the same request: send the buyer back to their existing checkout.
  if (order.status !== "pending") return NextResponse.json({ orderId: order.id, redirect: `/orders/${order.id}` });
  if (order.checkout_url) return NextResponse.json({ orderId: order.id, redirect: order.checkout_url });

  const baseUrl = process.env.APP_URL ?? new URL(req.url).origin;
  const session = await createCheckoutSession({
    orderId: order.id,
    email: order.email,
    items: await getOrderLineItems(order.id),
    baseUrl,
  });
  await attachCheckout(order.id, session.id, session.url);

  return NextResponse.json({ orderId: order.id, redirect: session.url }, { status: 201 });
}
