// POST /api/org/events/:id/photos — upload one photo (the browser shrinks it first).
// Stored in the database so the prototype needs no extra storage service.
import { NextResponse } from "next/server";
import { isUuid } from "@/lib/db";
import { currentUser, ownsEvent } from "@/lib/auth";
import { addPhoto } from "@/lib/org";
import { MAX_PHOTO_BYTES, sniffImage } from "@/lib/images";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  const { id } = await params;
  if (!isUuid(id) || !(await ownsEvent(user, id))) return NextResponse.json({ error: "Not your event" }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("photo");
  if (!file || typeof file === "string") return NextResponse.json({ error: "No photo" }, { status: 400 });
  if (file.size > MAX_PHOTO_BYTES) return NextResponse.json({ error: "Each photo must be under 4 MB." }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffImage(bytes); // trust the bytes, not the file name
  if (!mime) return NextResponse.json({ error: "Photos must be JPG, PNG or WebP." }, { status: 415 });

  const photoId = await addPhoto(id, mime, Buffer.from(bytes));
  if (!photoId) return NextResponse.json({ error: "An event can have up to 8 photos." }, { status: 409 });
  return NextResponse.json({ id: photoId }, { status: 201 });
}
