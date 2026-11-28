// /api/me/photo — the signed-in person's profile photo (fans and organisers).
// GET returns the photo, or a plain silhouette when there isn't one, so pages can always use <img>.
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { deleteUserPhoto, getUserPhoto, setUserPhoto } from "@/lib/fan";
import { sniffImage } from "@/lib/images";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 2 * 1024 * 1024;
const SILHOUETTE =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#d4ff3a"/>` +
  `<circle cx="32" cy="25" r="11" fill="#0b0b0f" opacity=".85"/><path d="M10 64c2-13 11-20 22-20s20 7 22 20z" fill="#0b0b0f" opacity=".85"/></svg>`;

export async function GET() {
  const user = await currentUser();
  const photo = user ? await getUserPhoto(user.id) : null;
  const headers = { "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" };
  if (!photo) return new NextResponse(SILHOUETTE, { headers: { ...headers, "Content-Type": "image/svg+xml" } });
  return new NextResponse(new Uint8Array(photo.data), { headers: { ...headers, "Content-Type": photo.mime } });
}

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (!rateLimit(`photo:${user.id}`, 20, 60 * 60_000)) return NextResponse.json({ error: "Too many uploads. Try again later." }, { status: 429 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("photo");
  if (!file || typeof file === "string") return NextResponse.json({ error: "No photo" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Your photo must be under 2 MB." }, { status: 413 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffImage(bytes); // trust the bytes, not the file name
  if (!mime) return NextResponse.json({ error: "Photos must be JPG, PNG or WebP." }, { status: 415 });
  await setUserPhoto(user.id, mime, Buffer.from(bytes));
  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  await deleteUserPhoto(user.id);
  return NextResponse.json({ ok: true });
}
