// POST /api/org/rush/:id — run the next 10 simulated seconds and return the numbers.
// GET reads the numbers; DELETE removes the sandbox copy.
import { NextResponse } from "next/server";
import { currentUser, ownsEvent } from "@/lib/auth";
import { isUuid } from "@/lib/db";
import { deleteRush, rushStats, tick } from "@/lib/rush";

export const runtime = "nodejs";
export const maxDuration = 30;

async function allowed(params: Promise<{ id: string }>) {
  const { id } = await params;
  const user = await currentUser();
  return isUuid(id) && (await ownsEvent(user, id)) ? id : null;
}

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = await allowed(params);
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    await tick(id);
    return NextResponse.json(await rushStats(id));
  } catch (err) {
    console.error("rush tick failed", err);
    return NextResponse.json({ error: "The simulation step failed." }, { status: 500 });
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = await allowed(params);
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await rushStats(id));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = await allowed(params);
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await deleteRush(id);
  return NextResponse.json({ ok: true });
}
