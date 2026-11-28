// POST /api/resale/:listingId/buy — hold a resale ticket for 10 minutes and go to payment.
import { NextResponse } from "next/server";
import { isUuid } from "@/lib/db";
import { resaleBuySchema } from "@/lib/validation";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";
import { holdResale, getOrder, expireHolds } from "@/lib/inventory";
import { startPayment, PaymentSetupError } from "@/lib/checkout";
import { appUrl } from "@/lib/mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return await handle(req, params);
  } catch (err) {
    if (err instanceof PaymentSetupError) return NextResponse.json({ error: err.message }, { status: 503 });
    console.error("Payment step failed", err);
    const msg = (err as Error)?.message ?? "";
    return NextResponse.json({ error: msg.startsWith("Stripe") ? "The payment provider refused the request. Please try again in a moment." : "Something went wrong starting your payment. Please try again." }, { status: 500 });
  }
}

async function handle(req: Request, params: Promise<{ id: string }>) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Unknown listing" }, { status: 404 });
  const ip = clientIp(req.headers);
  if (!rateLimit(`resale:${ip}`, 10, 60_000)) return NextResponse.json({ error: "Too many attempts. Please wait a minute." }, { status: 429 });

  const parsed = resaleBuySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Please check your details." }, { status: 400 });
  if (!(await verifyTurnstile(parsed.data.turnstileToken, ip))) {
    return NextResponse.json({ error: "Please complete the verification and try again." }, { status: 403 });
  }

  const { email, holderName, idempotencyKey } = parsed.data;
  let orderId = await holdResale(id, email, holderName, idempotencyKey);
  if (!orderId && (await expireHolds()) >= 0) orderId = await holdResale(id, email, holderName, idempotencyKey);
  if (!orderId) return NextResponse.json({ error: "Someone else is buying this ticket right now, or it's no longer available." }, { status: 409 });

  const order = await getOrder(orderId);
  const redirect = await startPayment(order!, appUrl(req));
  return NextResponse.json({ redirect });
}
