import { listOnSaleEvents } from "@/lib/inventory";
import { eventDate } from "@/lib/format";

// Cached for 60 seconds: during an on-sale, most visitors never reach the database.
export const revalidate = 60;

export default async function Home() {
  const events = await listOnSaleEvents();
  return (
    <>
      <h1>Upcoming events</h1>
      {events.length === 0 && <p className="muted">No events on sale right now.</p>}
      {events.map((e) => (
        <a key={e.id} href={`/events/${e.id}`} style={{ textDecoration: "none", color: "inherit" }}>
          <div className="card">
            <strong>{e.name}</strong>
            <div className="muted">{e.venue} · {eventDate(e.startsAt)}</div>
          </div>
        </a>
      ))}
    </>
  );
}
