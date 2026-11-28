// POST /api/transfers/:token/accept — the recipient (signed in with the right email) accepts.
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { acceptTransfer } from "@/lib/inventory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return NextResponse.json({ error: "Unknown transfer" }, { status: 404 });
  const ticketId = await acceptTransfer(token, user.email);
  return ticketId
    ? NextResponse.json({ ok: true, ticketId })
    : NextResponse.json({ error: "This transfer is no longer open, or it was sent to a different email." }, { status: 409 });
}
