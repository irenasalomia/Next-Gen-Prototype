// POST /api/scan — gate check. Gate devices, or organisers for their own events.
// 1) the live code must be genuine and from the last ~30 seconds, 2) the database lets each ticket in once.
import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, hasGateSession, ownsEvent } from "@/lib/auth";
import { verifyTicketCode } from "@/lib/qr";
import { admitTicket, getTicketInfo } from "@/lib/inventory";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const body = z.object({ code: z.string().trim().min(1).max(200), eventId: z.string().uuid() });

export async function POST(req: Request) {
  const [gate, user] = await Promise.all([hasGateSession(), currentUser()]);
  if (!gate && !(user?.isOrganiser && user.verified)) return NextResponse.json({ error: "Please unlock the scanner again." }, { status: 401 });
  if (!rateLimit(`scan:${clientIp(req.headers)}`, 120, 60_000)) {
    return NextResponse.json({ error: "Too many scans. Slow down." }, { status: 429 });
  }
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ result: "invalid" });
  if (!gate && !(await ownsEvent(user, parsed.data.eventId))) {
    return NextResponse.json({ error: "You can only scan your own events." }, { status: 403 });
  }

  const secret = process.env.QR_SECRET;
  if (!secret) return NextResponse.json({ error: "Scanner not configured" }, { status: 500 });
  const check = verifyTicketCode(parsed.data.code, secret);
  // "expired": a real code, but too old to be the live screen (a screenshot or a recording).
  if (!check.ok) return NextResponse.json({ result: check.reason });
  const ticketId = check.ticketId;

  const outcome = await admitTicket(ticketId, parsed.data.eventId);
  const info = outcome === "unknown" ? null : await getTicketInfo(ticketId);
  return NextResponse.json({
    result: outcome,
    holderName: info?.holder_name,
    ticketType: info?.type_name,
    eventName: info?.event_name,
    usedAt: outcome === "already_used" ? info?.used_at : undefined,
  });
}
