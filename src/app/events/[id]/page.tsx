import { notFound } from "next/navigation";
import { getEvent } from "@/lib/inventory";
import { eventDate } from "@/lib/format";
import BuyForm from "./BuyForm";

// Short cache: stock counts are at most 10 seconds old. The buy step always checks live stock.
export const revalidate = 10;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const event = await getEvent(id);
  if (!event || event.status === "draft") notFound();

  return (
    <>
      <h1>{event.name}</h1>
      <p className="muted">{event.venue} · {eventDate(event.startsAt)}</p>
      {event.status !== "on_sale" ? (
        <div className="card">Sales for this event are closed.</div>
      ) : (
        <BuyForm
          eventId={event.id}
          ticketTypes={event.ticketTypes}
          turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
        />
      )}
      <p className="muted" style={{ fontSize: 13 }}>
        Tickets are personal: each one carries the attendee's name and can't be transferred.
      </p>
    </>
  );
}
