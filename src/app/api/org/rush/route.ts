// POST /api/org/rush — start a rush test for one of your events (a hidden sandbox copy).
import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, ownsEvent } from "@/lib/auth";
import { rushStats, startRush } from "@/lib/rush";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

const body = z.object({
  eventId: z.string().uuid(),
  fans: z.number().int().min(100).max(20000),
  bots: z.number().int().min(0).max(200000),
  failPct: z.number().int().min(0).max(50),
  tickets: z.number().int().min(50).max(20000),
});

export async function POST(req: Request) {
  try {
    const user = await currentUser();
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Please check the numbers." }, { status: 400 });
    if (!(await ownsEvent(user, parsed.data.eventId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!rateLimit(`rush:${user!.id}`, 10, 60 * 60_000)) return NextResponse.json({ error: "That's a lot of rush tests. Try again later." }, { status: 429 });
    const id = await startRush(parsed.data.eventId, parsed.data);
    return NextResponse.json(await rushStats(id), { status: 201 });
  } catch (err) {
    console.error("rush start failed", err);
    return NextResponse.json({ error: "Couldn't start the rush test." }, { status: 500 });
  }
}
