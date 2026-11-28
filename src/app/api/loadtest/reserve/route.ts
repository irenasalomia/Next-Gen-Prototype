// POST /api/loadtest/reserve — used only by the k6 load tests.
// Runs the real reserve step (same database function as buyers) but skips Stripe,
// the bot check and the per-IP limit, which would otherwise block a test from one machine.
// Switched off unless LOAD_TEST_SECRET is set, and only works for the load-test event.
import { NextResponse } from "next/server";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { reserveTickets } from "@/lib/inventory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// (Not exported: Next.js route files may only export handlers and route settings.)
const LOAD_TEST_EVENT_ID = "99999999-9999-4999-8999-999999999999";
const LOAD_TEST_TYPE_ID = "99999999-9999-4999-8999-999999999901";

export async function POST(req: Request) {
  const secret = process.env.LOAD_TEST_SECRET;
  const given = req.headers.get("x-load-test-secret") ?? "";
  if (
    !secret ||
    given.length !== secret.length ||
    !timingSafeEqual(Buffer.from(given), Buffer.from(secret))
  ) {
    return new NextResponse(null, { status: 404 }); // looks like it doesn't exist
  }

  const n = randomUUID();
  const result = await reserveTickets(LOAD_TEST_EVENT_ID, `loadtest+${n}@example.com`, n, [
    { ticketTypeId: LOAD_TEST_TYPE_ID, quantity: 1, holderNames: ["Load Test"] },
  ]);
  if (result.ok) return NextResponse.json({ orderId: result.orderId }, { status: 201 });
  return NextResponse.json({ error: result.reason }, { status: result.reason === "SOLD_OUT" ? 409 : 400 });
}
