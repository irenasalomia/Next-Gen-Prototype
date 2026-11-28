// POST /api/admin/events/:id/status — put an event on sale, back to draft, or close sales.
import { NextResponse } from "next/server";
import { apiRole } from "@/lib/auth";
import { statusSchema } from "@/lib/admin-validation";
import { setEventStatus } from "@/lib/inventory";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await apiRole(["admin"]))) return NextResponse.json({ error: "Please log in again." }, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Unknown event" }, { status: 404 });

  const parsed = statusSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid status" }, { status: 400 });

  const ok = await setEventStatus(id, parsed.data.status);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Unknown event" }, { status: 404 });
}
