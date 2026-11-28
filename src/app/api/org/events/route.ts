// POST /api/org/events — create an event with its ticket types and rules. Any organiser.
import { NextResponse } from "next/server";
import { currentUser, isVerifiedOrganiser } from "@/lib/auth";
import { newEventSchema } from "@/lib/validation";
import { createEvent } from "@/lib/org";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user?.isOrganiser) return NextResponse.json({ error: "Please sign in as an organiser." }, { status: 401 });
  if (!isVerifiedOrganiser(user)) return NextResponse.json({ error: "Enter your EPS organiser code first." }, { status: 403 });
  if (!rateLimit(`create:${user.id}`, 20, 60 * 60_000)) return NextResponse.json({ error: "Too many events created. Try later." }, { status: 429 });

  const parsed = newEventSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    return NextResponse.json({ error: `${i?.path.join(" ") || "Event"}: ${i?.message}` }, { status: 400 });
  }
  const id = await createEvent(user.id, parsed.data);
  return NextResponse.json({ id }, { status: 201 });
}
