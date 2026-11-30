// GET /api/users/:id/photo — a friend's profile photo. Only friends (or people with a pending
// request) see it; everyone else gets the plain silhouette.
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { isUuid } from "@/lib/db";
import { canSeePhoto, getUserPhoto } from "@/lib/fan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SILHOUETTE =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#ffb547"/>` +
  `<circle cx="32" cy="25" r="11" fill="#0b0b0f" opacity=".85"/><path d="M10 64c2-13 11-20 22-20s20 7 22 20z" fill="#0b0b0f" opacity=".85"/></svg>`;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await currentUser();
  const headers = { "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" };
  const photo = viewer && isUuid(id) && (await canSeePhoto(viewer.id, id)) ? await getUserPhoto(id) : null;
  if (!photo) return new NextResponse(SILHOUETTE, { headers: { ...headers, "Content-Type": "image/svg+xml" } });
  return new NextResponse(new Uint8Array(photo.data), { headers: { ...headers, "Content-Type": photo.mime } });
}
