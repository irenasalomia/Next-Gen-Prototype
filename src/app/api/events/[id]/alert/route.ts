// POST /api/events/:id/alert — { on: true | false } for the signed-in fan.
import { NextResponse } from "next/server";
import { z } from "zod";
import { isUuid } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { setAlert } from "@/lib/fan";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await currentUser();
    if (!user || user.isOrganiser) return NextResponse.json({ error: "Sign in to save events." }, { status: 401 });
    const { id } = await params;
    if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!rateLimit(`alert:${user.id}`, 120, 60_000)) return NextResponse.json({ error: "Slow down." }, { status: 429 });
    const parsed = z.object({ on: z.boolean() }).safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
    const result = await setAlert(user.id, id, parsed.data.on);
    return NextResponse.json({ ok: true, on: parsed.data.on, ...(typeof result === "number" ? { likes: result } : {}) });
  } catch (err) {
    console.error("alert failed", err);
    return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });
  }
}
