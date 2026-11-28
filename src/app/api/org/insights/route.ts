// GET /api/org/insights?event=&measure=&dimension= — live numbers for the organiser dashboard.
import { NextResponse } from "next/server";
import { isUuid } from "@/lib/db";
import { isVerifiedOrganiser, currentUser, ownsEvent } from "@/lib/auth";
import { insightsSummary, breakdown, listCharts, type Measure, type Dimension } from "@/lib/org";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MEASURES: Measure[] = ["tickets", "revenue", "orders"];
const DIMS: Dimension[] = ["type", "day", "weekday", "hour", "channel"];

export async function GET(req: Request) {
  const user = await currentUser();
  if (!isVerifiedOrganiser(user)) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const url = new URL(req.url);
  const eventId = url.searchParams.get("event");
  const measure = url.searchParams.get("measure") as Measure;
  const dimension = url.searchParams.get("dimension") as Dimension;
  if (!isUuid(eventId) || !MEASURES.includes(measure) || !DIMS.includes(dimension)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  if (!(await ownsEvent(user, eventId))) return NextResponse.json({ error: "Not your event" }, { status: 403 });

  const [summary, preview, saved] = await Promise.all([
    insightsSummary(eventId),
    breakdown(eventId, measure, dimension),
    listCharts(user.id, eventId),
  ]);
  const charts = await Promise.all(saved.map(async (c) => ({ ...c, rows: await breakdown(eventId, c.measure, c.dimension) })));
  return NextResponse.json({ summary, preview, charts }, { headers: { "Cache-Control": "no-store" } });
}
