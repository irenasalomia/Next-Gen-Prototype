// Minimal Stripe client using the REST API directly (no SDK needed).
// - Checkout Sessions: Stripe hosts the card form, so card data never reaches us.
// - Webhook verification: same scheme as Stripe's SDK (HMAC-SHA256 over "timestamp.body").
import { createHmac, timingSafeEqual } from "node:crypto";

const API = "https://api.stripe.com/v1";

export type LineItem = { name: string; unitAmountCents: number; currency: string; quantity: number };

/** Stripe expects form encoding with bracketed keys, e.g. line_items[0][quantity]=2. */
export function toForm(obj: Record<string, unknown>, prefix = ""): URLSearchParams {
  const out = new URLSearchParams();
  const walk = (value: unknown, key: string) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${key}[${i}]`));
    else if (typeof value === "object")
      Object.entries(value as Record<string, unknown>).forEach(([k, v]) => walk(v, key ? `${key}[${k}]` : k));
    else out.append(key, String(value));
  };
  walk(obj, prefix);
  return out;
}

export function buildCheckoutParams(args: {
  orderId: string;
  email: string;
  items: LineItem[];
  baseUrl: string;
  nowSeconds?: number;
}) {
  const now = args.nowSeconds ?? Math.floor(Date.now() / 1000);
  return toForm({
    mode: "payment",
    customer_email: args.email || undefined,
    client_reference_id: args.orderId,
    metadata: { order_id: args.orderId },
    payment_intent_data: { metadata: { order_id: args.orderId } },
    line_items: args.items.map((i) => ({
      quantity: i.quantity,
      price_data: {
        currency: i.currency.toLowerCase(),
        unit_amount: i.unitAmountCents,
        product_data: { name: i.name },
      },
    })),
    // Stripe's minimum session lifetime is 30 minutes, longer than our 10-minute hold.
    // A payment after the hold expires is handled by confirm_payment (re-reserve or refund).
    expires_at: now + 31 * 60,
    success_url: `${args.baseUrl}/orders/${args.orderId}?paid=1`,
    cancel_url: `${args.baseUrl}/orders/${args.orderId}?cancelled=1`,
  });
}

async function stripePost(path: string, body: URLSearchParams, idempotencyKey: string) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
      // Retrying with the same key returns the same object instead of creating a second one.
      "Idempotency-Key": idempotencyKey,
    },
    body,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Stripe ${path} failed: ${json?.error?.message ?? res.status}`);
  return json;
}

export async function createCheckoutSession(args: { orderId: string; email: string; items: LineItem[]; baseUrl: string }) {
  const session = await stripePost("/checkout/sessions", buildCheckoutParams(args), `checkout-${args.orderId}`);
  return { id: session.id as string, url: session.url as string };
}

export async function refundPayment(paymentIntentId: string, orderId: string) {
  return stripePost("/refunds", toForm({ payment_intent: paymentIntentId, metadata: { order_id: orderId } }), `refund-${orderId}`);
}

/**
 * Verifies the Stripe-Signature header. Returns the parsed event, or throws.
 * `payload` must be the raw request body exactly as received.
 */
export function verifyWebhook(payload: string, header: string | null, secret: string, toleranceSec = 300, nowSec?: number) {
  if (!header) throw new Error("Missing Stripe-Signature header");
  let timestamp = "";
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.split("=", 2);
    if (k === "t") timestamp = v;
    if (k === "v1" && v) signatures.push(v);
  }
  if (!timestamp || signatures.length === 0) throw new Error("Malformed Stripe-Signature header");

  const age = Math.abs((nowSec ?? Math.floor(Date.now() / 1000)) - Number(timestamp));
  if (!Number.isFinite(age) || age > toleranceSec) throw new Error("Webhook timestamp outside tolerance");

  const expected = Buffer.from(createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex"));
  const match = signatures.some((s) => {
    const given = Buffer.from(s);
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  if (!match) throw new Error("Invalid webhook signature");
  return JSON.parse(payload);
}
