// POST /api/orders/:id/details — step 2: names, emails, then off to payment.
import { NextResponse } from "next/server";
import { isUuid } from "@/lib/db";
import { detailsSchema } from "@/lib/validation";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { getOrder, setOrderDetails } from "@/lib/inventory";
import { startPayment } from "@/lib/checkout";
import { appUrl } from "@/lib/mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Unknown order" }, { status: 404 });
  if (!rateLimit(`details:${clientIp(req.headers)}`, 20, 60_000)) {
    return NextResponse.json({ error: "Too many attempts. Please wait a minute." }, { status: 429 });
  }
  const parsed = detailsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Please check the details." }, { status: 400 });
  const d = parsed.data;

  const order = await getOrder(id);
  if (!order || order.kind !== "primary") return NextResponse.json({ error: "Unknown order" }, { status: 404 });
  if (order.status === "paid") return NextResponse.json({ redirect: `/orders/${id}` });

  // Once payment has started, details are locked (Stripe already shows the amount and email).
  if (!order.checkoutUrl) {
    const result = await setOrderDetails(
      id,
      d.email,
      d.items.map((i) => ({ ticketTypeId: i.ticketTypeId, holderNames: i.holderNames, holderEmails: d.split ? i.holderEmails : undefined })),
    );
    if (result === "expired") return NextResponse.json({ error: "Your hold ended and the tickets went back on sale." }, { status: 410 });
    if (result === "bad") return NextResponse.json({ error: "Please add a name for every ticket." }, { status: 400 });
  }

  const fresh = await getOrder(id);
  const redirect = await startPayment(fresh!, appUrl(req));
  return NextResponse.json({ redirect });
}
