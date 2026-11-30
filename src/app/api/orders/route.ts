// POST /api/orders — step 1 of buying: take the stock and start a 10-minute hold.
// Checks in order: rate limit → validate → bot check → reserve.
import { NextResponse } from "next/server";
import { holdRequestSchema } from "@/lib/validation";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";
import { reserveTickets, expireHolds } from "@/lib/inventory";
import { openDueSales } from "@/lib/fan";
import { mayBuy } from "@/lib/queue";
import { currentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MESSAGES = {
  SOLD_OUT: "Sorry, there aren't enough tickets left for that selection.",
  NOT_ON_SALE: "This event isn't on sale right now.",
  BAD_REQUEST: "Something in your selection isn't valid. Please check and try again.",
} as const;

export async function POST(req: Request) {
  const ip = clientIp(req.headers);
  if (!rateLimit(`hold:${ip}`, 10, 60_000)) {
    return NextResponse.json({ error: "Too many attempts. Please wait a minute." }, { status: 429 });
  }
  const parsed = holdRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? MESSAGES.BAD_REQUEST }, { status: 400 });
  const body = parsed.data;

  if (!(await verifyTurnstile(body.turnstileToken, ip))) {
    return NextResponse.json({ error: "Please complete the verification and try again." }, { status: 403 });
  }

  await openDueSales(body.eventId); // first buyer after the on-sale time opens the drop
  // Queued drops: only fans whose turn it is can hold tickets.
  const user = await currentUser();
  if (!(await mayBuy(body.eventId, user && !user.isOrganiser ? user.id : null))) {
    return NextResponse.json({ error: "It's not your turn yet. Join the queue and we'll let you in." }, { status: 403 });
  }
  let result = await reserveTickets(body.eventId, body.idempotencyKey, body.items, "web");
  // Sold out? Expired holds may still be counted: free them and try once more.
  if (!result.ok && result.reason === "SOLD_OUT" && (await expireHolds()) > 0) {
    result = await reserveTickets(body.eventId, body.idempotencyKey, body.items, "web");
  }
  if (!result.ok) {
    return NextResponse.json({ error: MESSAGES[result.reason] }, { status: result.reason === "SOLD_OUT" ? 409 : 400 });
  }
  return NextResponse.json({ orderId: result.orderId }, { status: 201 });
}
