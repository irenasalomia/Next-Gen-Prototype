// PATCH /api/org/events/:id — status and rule switches (transfers, resale, dynamic pricing).
import { NextResponse } from "next/server";
import { isUuid } from "@/lib/db";
import { currentUser, ownsEvent } from "@/lib/auth";
import { eventSettingsSchema } from "@/lib/validation";
import { updateEventSettings } from "@/lib/org";

export const runtime = "nodejs";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  const { id } = await params;
  if (!isUuid(id) || !(await ownsEvent(user, id))) return NextResponse.json({ error: "Not your event" }, { status: 403 });
  const parsed = eventSettingsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad settings" }, { status: 400 });
  await updateEventSettings(id, parsed.data);
  return NextResponse.json({ ok: true });
}
