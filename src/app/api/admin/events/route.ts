// POST /api/admin/events — create an event with its ticket types. Admin only.
import { NextResponse } from "next/server";
import { apiRole } from "@/lib/auth";
import { newEventSchema } from "@/lib/admin-validation";
import { createEvent } from "@/lib/inventory";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!(await apiRole(["admin"]))) return NextResponse.json({ error: "Please log in again." }, { status: 401 });

  const parsed = newEventSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: `${issue?.path.join(" ")}: ${issue?.message}` }, { status: 400 });
  }
  const id = await createEvent(parsed.data);
  return NextResponse.json({ id }, { status: 201 });
}
