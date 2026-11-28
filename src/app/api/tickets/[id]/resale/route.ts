// POST   /api/tickets/:id/resale — list a ticket (holder only, never above face value)
// DELETE /api/tickets/:id/resale — take it off sale (not while someone is paying)
import { NextResponse } from "next/server";
import { isUuid } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { listingSchema } from "@/lib/validation";
import { listForResale, cancelListing } from "@/lib/inventory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (!isUuid(id)) return NextResponse.json({ error: "Unknown ticket" }, { status: 404 });
  const parsed = listingSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a price." }, { status: 400 });

  const result = await listForResale(id, user.email, parsed.data.priceCents);
  return result === "listed"
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "This ticket can't be listed. The price must be at or below what was paid, and the organiser must allow resale." }, { status: 409 });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (!isUuid(id)) return NextResponse.json({ error: "Unknown ticket" }, { status: 404 });
  const ok = await cancelListing(id, user.email);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Someone is paying for it right now. Try again in a few minutes." }, { status: 409 });
}
