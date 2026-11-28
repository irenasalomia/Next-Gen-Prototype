// POST /api/org/charts — save a custom chart to the organiser's dashboard.
import { NextResponse } from "next/server";
import { isVerifiedOrganiser, currentUser, ownsEvent } from "@/lib/auth";
import { chartSchema } from "@/lib/validation";
import { saveChart } from "@/lib/org";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const user = await currentUser();
  if (!isVerifiedOrganiser(user)) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const parsed = chartSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad chart" }, { status: 400 });
  const c = parsed.data;
  if (!(await ownsEvent(user, c.eventId))) return NextResponse.json({ error: "Not your event" }, { status: 403 });
  const id = await saveChart(user.id, c.eventId, c.measure, c.dimension, c.kind);
  return NextResponse.json({ id }, { status: 201 });
}
