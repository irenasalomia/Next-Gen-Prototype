// POST   /api/tickets/:id/transfer — start a transfer (holder only, if the organiser allows it)
// DELETE /api/tickets/:id/transfer — cancel it before it's accepted
import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { isUuid } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { transferSchema } from "@/lib/validation";
import { rateLimit } from "@/lib/rate-limit";
import { startTransfer, cancelTransfer, getTransfer } from "@/lib/inventory";
import { appUrl, emailEnabled, sendEmail } from "@/lib/mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (!isUuid(id)) return NextResponse.json({ error: "Unknown ticket" }, { status: 404 });
  if (!rateLimit(`transfer:${user.id}`, 10, 60 * 60_000)) return NextResponse.json({ error: "Too many transfers. Try again later." }, { status: 429 });

  const parsed = transferSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the name and email." }, { status: 400 });

  const token = randomBytes(24).toString("base64url"); // unguessable acceptance link
  const result = await startTransfer(id, user.email, parsed.data.toName, parsed.data.toEmail, token);
  if (result === "same_person") return NextResponse.json({ error: "That's already your email." }, { status: 400 });
  if (result !== "pending") return NextResponse.json({ error: "This ticket can't be transferred right now." }, { status: 409 });

  const link = `${appUrl(req)}/transfer/${token}`;
  const info = await getTransfer(token);
  await sendEmail(parsed.data.toEmail, `${user.name ?? user.email} sent you a ticket`, [
    `${user.name ?? user.email} is giving you a ticket for ${info?.event_name ?? "an event"}.`,
    "Accept it to get a ticket in your own name.",
  ], { url: link, label: "Accept the ticket" });

  // Without an email service (demo mode) the sender gets the link to pass on themselves.
  return NextResponse.json({ ok: true, ...(emailEnabled() ? {} : { demoLink: link }) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (!isUuid(id)) return NextResponse.json({ error: "Unknown ticket" }, { status: 404 });
  const ok = await cancelTransfer(id, user.email);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Nothing to cancel." }, { status: 409 });
}
