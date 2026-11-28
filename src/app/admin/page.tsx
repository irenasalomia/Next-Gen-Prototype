import { requirePageRole } from "@/lib/auth";
import { getSalesOverview, getRecentOrders } from "@/lib/inventory";
import { money, eventDate } from "@/lib/format";
import AutoRefresh from "@/components/AutoRefresh";
import StatusButtons from "./StatusButtons";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin", robots: { index: false } };

export default async function AdminPage() {
  await requirePageRole(["admin"], "/admin");
  const [rows, orders] = await Promise.all([getSalesOverview(), getRecentOrders()]);

  // Group ticket-type rows by event.
  const events = new Map<string, { info: (typeof rows)[number]; types: typeof rows }>();
  for (const r of rows) {
    if (!events.has(r.event_id)) events.set(r.event_id, { info: r, types: [] });
    if (r.type_id) events.get(r.event_id)!.types.push(r);
  }

  return (
    <>
      <AutoRefresh seconds={10} />
      <div className="row">
        <h1>Admin</h1>
        <form method="post" action="/api/auth/logout">
          <button type="submit" className="link-button">Log out</button>
        </form>
      </div>
      <p>
        <a href="/admin/events/new">+ New event</a> · <a href="/gate">Open gate scanner</a>
      </p>
      <p className="muted" style={{ fontSize: 13 }}>Live: refreshes every 10 seconds.</p>

      {[...events.values()].map(({ info, types }) => {
        const currency = types[0]?.currency ?? "EUR";
        const totals = types.reduce(
          (t, x) => ({
            capacity: t.capacity + (x.capacity ?? 0),
            sold: t.sold + x.sold,
            held: t.held + x.held,
            scanned: t.scanned + x.scanned,
            revenue: t.revenue + x.revenue_cents,
          }),
          { capacity: 0, sold: 0, held: 0, scanned: 0, revenue: 0 },
        );
        return (
          <section key={info.event_id} className="card">
            <div className="row">
              <div>
                <strong>{info.event_name}</strong>{" "}
                <span className={`badge status-${info.status}`}>{info.status.replace("_", " ")}</span>
                <div className="muted">{info.venue} · {eventDate(info.starts_at)}</div>
              </div>
              <a href={`/events/${info.event_id}`}>Public page</a>
            </div>

            <div className="stats">
              <div><span>{money(totals.revenue, currency)}</span>revenue</div>
              <div><span>{totals.sold}</span>sold of {totals.capacity}</div>
              <div><span>{totals.held}</span>on hold now</div>
              <div><span>{totals.scanned}</span>checked in</div>
            </div>

            <table className="table">
              <thead>
                <tr><th>Ticket type</th><th>Price</th><th>Sold</th><th>Held</th><th>Left</th><th>In</th></tr>
              </thead>
              <tbody>
                {types.map((t) => (
                  <tr key={t.type_id}>
                    <td>{t.type_name}</td>
                    <td>{money(t.price_cents ?? 0, t.currency ?? currency)}</td>
                    <td>
                      {t.sold}
                      <div className="bar"><div style={{ width: `${Math.min(100, (100 * t.sold) / (t.capacity || 1))}%` }} /></div>
                    </td>
                    <td>{t.held}</td>
                    <td>{(t.capacity ?? 0) - t.sold - t.held}</td>
                    <td>{t.scanned}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <StatusButtons eventId={info.event_id} status={info.status} />
          </section>
        );
      })}

      <h2>Latest orders</h2>
      <table className="table card">
        <thead>
          <tr><th>When</th><th>Event</th><th>Buyer</th><th>Total</th><th>Status</th></tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td>{new Date(o.created_at).toLocaleString("en-GB", { timeZone: "Europe/Bucharest", dateStyle: "short", timeStyle: "short" })}</td>
              <td>{o.event_name}</td>
              <td>{o.email}</td>
              <td>{money(o.total_cents, o.currency)}</td>
              <td><span className={`badge order-${o.status}`}>{o.status}</span></td>
            </tr>
          ))}
          {orders.length === 0 && (
            <tr><td colSpan={5} className="muted">No orders yet.</td></tr>
          )}
        </tbody>
      </table>
    </>
  );
}
