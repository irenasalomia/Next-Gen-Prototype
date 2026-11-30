import { notFound, redirect } from "next/navigation";
import { isUuid } from "@/lib/db";
import { getEvent } from "@/lib/inventory";
import { requireFan } from "@/lib/auth";
import SiteHeader from "@/components/SiteHeader";
import QueueRoom from "./QueueRoom";

export const dynamic = "force-dynamic";
export const metadata = { title: "Queue", robots: { index: false } };

export default async function QueuePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  await requireFan(`/events/${id}/queue`);
  const event = await getEvent(id);
  if (!event || event.sandbox || event.status === "draft") notFound();
  if (!event.queueEnabled) redirect(`/events/${id}`);
  return (
    <>
      <SiteHeader />
      <main className="wrap page" style={{ maxWidth: 720 }}>
        <QueueRoom eventId={id} eventName={event.name} brandColor={event.brandColor} turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY} />
      </main>
    </>
  );
}
