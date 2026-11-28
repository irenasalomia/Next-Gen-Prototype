// POST /api/events/:id/rating — { stars: 1..5 }. Only people who went can rate.
import { NextResponse } from "next/server";
import { z } from "zod";
import { isUuid } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { rateEvent } from "@/lib/fan";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await currentUser();
    if (!user || user.isOrganiser) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    const { id } = await params;
    const parsed = z.object({ stars: z.number().int().min(1).max(5) }).safeParse(await req.json().catch(() => null));
    if (!isUuid(id) || !parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
    const ok = await rateEvent(user.id, id, parsed.data.stars);
    if (!ok) return NextResponse.json({ error: "You can rate an event after you've been." }, { status: 403 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("rating failed", err);
    return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });
  }
}
