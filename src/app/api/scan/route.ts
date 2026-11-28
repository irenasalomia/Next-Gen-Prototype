// POST /api/scan — gate check. Staff only.
// 1) the QR signature must be genuine, 2) the database lets each ticket in once.
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiRole } from "@/lib/auth";
import { verifyTicketCode } from "@/lib/qr";
import { useTicket, getTicketInfo } from "@/lib/inventory";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const body = z.object({
  code: z.string().trim().min(1).max(200),
  eventId: z.string().uuid().optional(),
});

export async function POST(req: Request) {
  const role = await apiRole(["gate", "admin"]);
  if (!role) return NextResponse.json({ error: "Please log in again." }, { status: 401 });

  // Generous (a gate scans fast), but stops someone brute-forcing codes.
  if (!rateLimit(`scan:${clientIp(req.headers)}`, 120, 60_000)) {
    return NextResponse.json({ error: "Too many scans. Slow down." }, { status: 429 });
  }

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ result: "invalid" });

  const secret = process.env.QR_SECRET;
  if (!secret) return NextResponse.json({ error: "Scanner not configured" }, { status: 500 });

  const ticketId = verifyTicketCode(parsed.data.code, secret);
  if (!ticketId) return NextResponse.json({ result: "invalid" }); // forged or not one of ours

  const result = await useTicket(ticketId, parsed.data.eventId);
  const info = result === "unknown" ? null : await getTicketInfo(ticketId);
  return NextResponse.json({
    result,
    holderName: info?.holder_name,
    ticketType: info?.type_name,
    eventName: info?.event_name,
    usedAt: result === "already_used" ? info?.used_at : undefined,
  });
}
