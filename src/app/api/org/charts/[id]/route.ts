// DELETE /api/org/charts/:id — remove one of your saved charts.
import { NextResponse } from "next/server";
import { isUuid } from "@/lib/db";
import { isVerifiedOrganiser, currentUser } from "@/lib/auth";
import { deleteChart } from "@/lib/org";

export const runtime = "nodejs";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!isVerifiedOrganiser(user)) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Unknown chart" }, { status: 404 });
  return (await deleteChart(user.id, id)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Unknown chart" }, { status: 404 });
}
