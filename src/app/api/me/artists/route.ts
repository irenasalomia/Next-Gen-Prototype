// PUT /api/me/artists — the artists and festivals a fan follows (sign-up step, or editing later).
import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser } from "@/lib/auth";
import { saveFollows } from "@/lib/fan";

export const runtime = "nodejs";

const body = z.object({
  artistIds: z.array(z.string().uuid()).max(100),
  series: z.array(z.string().regex(/^[a-z0-9-]{1,40}$/)).max(20),
});

export async function PUT(req: Request) {
  try {
    const user = await currentUser();
    if (!user || user.isOrganiser) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
    await saveFollows(user.id, parsed.data.artistIds, parsed.data.series);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("save artists failed", err);
    return NextResponse.json({ error: "Couldn't save. Please try again." }, { status: 500 });
  }
}
