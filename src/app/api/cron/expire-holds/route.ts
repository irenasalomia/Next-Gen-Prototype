// GET /api/cron/expire-holds — frees stock from unpaid holds.
// Call it every minute from a scheduler (Supabase pg_cron, GitHub Actions, cron-job.org).
// The buy route also frees holds on demand when an event looks sold out.
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { expireHolds } from "@/lib/inventory";
import { openDueSales } from "@/lib/fan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const expected = process.env.CRON_SECRET;
  const given = req.headers.get("authorization") ?? "";
  const ok =
    !!expected &&
    given.length === `Bearer ${expected}`.length &&
    timingSafeEqual(Buffer.from(given), Buffer.from(`Bearer ${expected}`));
  if (!ok) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const released = await expireHolds();
  const opened = await openDueSales(); // ticket drops whose time has come
  return NextResponse.json({ released, opened: opened.length });
}
