// GET /api/photos/:id — serves an event photo stored in the database.
import { isUuid } from "@/lib/db";
import { getPhoto } from "@/lib/inventory";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return new Response(null, { status: 404 });
  const photo = await getPhoto(id);
  if (!photo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": photo.mime,
      // Photos never change (a new upload gets a new id), so browsers and the CDN can keep them.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
