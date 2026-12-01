// /api/queue/:eventId — POST joins the queue (bot check, one place per account), GET reads your place.
import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser } from "@/lib/auth";
import { isUuid, pool } from "@/lib/db";
import { joinQueue, queueStatus } from "@/lib/queue";
import { openDueSales } from "@/lib/fan";
import { verifyTurnstile } from "@/lib/turnstile";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function guard(params: Promise<{ eventId: string }>) {
  const { eventId } = await params;
  const user = await currentUser();
  if (!user || user.isOrganiser) return { error: NextResponse.json({ error: "Please sign in." }, { status: 401 }) };
  if (!isUuid(eventId)) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const { rows } = await pool.query(`SELECT queue_enabled, status, sandbox FROM events WHERE id = $1`, [eventId]);
  if (!rows[0]?.queue_enabled || rows[0].sandbox || !["announced", "on_sale"].includes(rows[0].status)) {
    return { error: NextResponse.json({ error: "This event has no queue." }, { status: 404 }) };
  }
  return { eventId, user };
}

export async function POST(req: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const g = await guard(params);
  if ("error" in g) return g.error;
  const ip = clientIp(req.headers);
  if (!rateLimit(`queue-join:${ip}`, 20, 60_000)) return NextResponse.json({ error: "Too many attempts. Please wait a minute." }, { status: 429 });
  const body = z.object({ turnstileToken: z.string().max(2048).optional() }).safeParse(await req.json().catch(() => ({})));
  if (!(await verifyTurnstile(body.success ? body.data.turnstileToken : undefined, ip))) {
    return NextResponse.json({ error: "Please complete the check that you're not a bot." }, { status: 403 });
  }
  try {
    await openDueSales(g.eventId);
    await joinQueue(g.eventId, g.user.id);
    return NextResponse.json(await queueStatus(g.eventId, g.user.id));
  } catch (err) {
    console.error("queue join failed", err);
    return NextResponse.json({ error: "Couldn't join the queue. Please try again in a moment." }, { status: 500 });
  }
}

export async function GET(req: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const g = await guard(params);
  if ("error" in g) return g.error;
  if (!rateLimit(`queue-poll:${g.user.id}`, 60, 60_000)) return NextResponse.json({ error: "Slow down." }, { status: 429 });
  try {
    await openDueSales(g.eventId);
    return NextResponse.json(await queueStatus(g.eventId, g.user.id));
  } catch (err) {
    console.error("queue status failed", err);
    return NextResponse.json({ error: "Couldn't check your place." }, { status: 500 });
  }
}
