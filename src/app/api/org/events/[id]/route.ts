// PATCH /api/org/events/:id — status and rule switches (transfers, resale, dynamic pricing).
// Putting an announced event on sale emails the fans who asked to be told.
import { NextResponse } from "next/server";
import { isUuid } from "@/lib/db";
import { currentUser, ownsEvent } from "@/lib/auth";
import { eventSettingsSchema } from "@/lib/validation";
import { updateEventSettings } from "@/lib/org";
import { sendOnSaleAlerts } from "@/lib/fan";
import { appUrl } from "@/lib/mail";

export const runtime = "nodejs";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  const { id } = await params;
  if (!isUuid(id) || !(await ownsEvent(user, id))) return NextResponse.json({ error: "Not your event" }, { status: 403 });
  const parsed = eventSettingsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad settings" }, { status: 400 });
  await updateEventSettings(id, parsed.data);
  // Going on sale: email everyone who asked to be told.
  const alerted = parsed.data.status === "on_sale" ? await sendOnSaleAlerts(id, appUrl(req)) : 0;
  return NextResponse.json({ ok: true, alerted });
}
