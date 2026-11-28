// Thin wrapper around the database functions in db/schema.sql.
// All the safety lives in the database; this file maps results and errors.
import { Pool } from "pg";

const globalForPg = globalThis as unknown as { pgPool?: Pool };
// Reuse one pool across hot reloads in development.
export const pool =
  globalForPg.pgPool ?? new Pool({
    connectionString: process.env.DATABASE_URL,
    // Small per-instance pool: serverless runs many instances; use the provider's pooled URL.
    max: Number(process.env.PG_POOL_MAX ?? 5),
  });
if (process.env.NODE_ENV !== "production") globalForPg.pgPool = pool;

// ---------- Types ----------

export type TicketType = {
  id: string;
  name: string;
  priceCents: number;
  currency: string;
  remaining: number;
  maxPerOrder: number;
};

export type EventWithTypes = {
  id: string;
  name: string;
  venue: string;
  startsAt: Date;
  status: string;
  ticketTypes: TicketType[];
};

export type CartItem = { ticketTypeId: string; quantity: number; holderNames: string[] };

export type ReserveResult =
  | { ok: true; orderId: string }
  | { ok: false; reason: "SOLD_OUT" | "NOT_ON_SALE" | "BAD_REQUEST" };

// ---------- Reads ----------

export async function listOnSaleEvents() {
  const { rows } = await pool.query(
    `SELECT id, name, venue, starts_at FROM events
      WHERE status = 'on_sale' ORDER BY starts_at`,
  );
  return rows.map((r) => ({ id: r.id, name: r.name, venue: r.venue, startsAt: r.starts_at as Date }));
}

export async function getEvent(eventId: string): Promise<EventWithTypes | null> {
  const { rows } = await pool.query(
    `SELECT e.id, e.name, e.venue, e.starts_at, e.status,
            COALESCE(json_agg(json_build_object(
              'id', t.id, 'name', t.name, 'priceCents', t.price_cents, 'currency', t.currency,
              'remaining', t.capacity - t.reserved, 'maxPerOrder', t.max_per_order)
              ORDER BY t.price_cents) FILTER (WHERE t.id IS NOT NULL), '[]') AS types
       FROM events e LEFT JOIN ticket_types t ON t.event_id = e.id
      WHERE e.id = $1 GROUP BY e.id`,
    [eventId],
  );
  if (!rows[0]) return null;
  const r = rows[0];
  return { id: r.id, name: r.name, venue: r.venue, startsAt: r.starts_at, status: r.status, ticketTypes: r.types };
}

export async function getOrder(orderId: string) {
  const { rows } = await pool.query(
    `SELECT o.id, o.event_id, o.email, o.status, o.total_cents, o.currency, o.expires_at,
            o.checkout_url, e.name AS event_name, e.venue, e.starts_at
       FROM orders o JOIN events e ON e.id = o.event_id WHERE o.id = $1`,
    [orderId],
  );
  return rows[0] ?? null;
}

export async function getOrderLineItems(orderId: string) {
  const { rows } = await pool.query(
    `SELECT t.name, oi.quantity, oi.unit_price_cents, t.currency
       FROM order_items oi JOIN ticket_types t ON t.id = oi.ticket_type_id
      WHERE oi.order_id = $1 ORDER BY t.name`,
    [orderId],
  );
  return rows.map((r) => ({
    name: r.name as string,
    quantity: r.quantity as number,
    unitAmountCents: r.unit_price_cents as number,
    currency: r.currency as string,
  }));
}

export async function getTickets(orderId: string) {
  const { rows } = await pool.query(
    `SELECT tk.id, tk.holder_name, tk.status, t.name AS type_name
       FROM tickets tk JOIN ticket_types t ON t.id = tk.ticket_type_id
      WHERE tk.order_id = $1 ORDER BY tk.issued_at, tk.holder_name`,
    [orderId],
  );
  return rows as { id: string; holder_name: string; status: string; type_name: string }[];
}

// ---------- Writes (all via the guarded database functions) ----------

export async function reserveTickets(
  eventId: string,
  email: string,
  idempotencyKey: string,
  items: CartItem[],
): Promise<ReserveResult> {
  const payload = JSON.stringify(
    items.map((i) => ({ ticket_type_id: i.ticketTypeId, quantity: i.quantity, holder_names: i.holderNames })),
  );
  try {
    const { rows } = await pool.query(
      "SELECT reserve_tickets($1, $2, $3, $4::jsonb) AS order_id",
      [eventId, email, idempotencyKey, payload],
    );
    return { ok: true, orderId: rows[0].order_id };
  } catch (err: any) {
    const known = ["SOLD_OUT", "NOT_ON_SALE", "BAD_REQUEST"] as const;
    const reason = known.find((k) => err?.message === k);
    if (reason) return { ok: false, reason };
    throw err;
  }
}

export async function attachCheckout(orderId: string, sessionId: string, url: string) {
  const { rows } = await pool.query("SELECT attach_checkout($1, $2, $3) AS ok", [orderId, sessionId, url]);
  return rows[0]?.ok === true;
}

export async function expireHolds(): Promise<number> {
  const { rows } = await pool.query("SELECT expire_holds() AS n");
  return rows[0].n;
}

/** Call only after verifying the Stripe webhook signature. */
export async function confirmPayment(orderId: string, stripeEventId: string) {
  const { rows } = await pool.query("SELECT confirm_payment($1, $2) AS result", [orderId, stripeEventId]);
  return rows[0].result as "paid" | "duplicate" | "refund_needed";
}

export type ScanResult = "valid" | "already_used" | "wrong_event" | "void" | "unknown";

/** Call only after verifyTicketCode() has accepted the QR. */
export async function useTicket(ticketId: string, eventId?: string) {
  const { rows } = await pool.query("SELECT use_ticket($1, $2) AS result", [ticketId, eventId ?? null]);
  return rows[0].result as ScanResult;
}

export async function getTicketInfo(ticketId: string) {
  const { rows } = await pool.query(
    `SELECT tk.holder_name, tk.used_at, t.name AS type_name, e.name AS event_name
       FROM tickets tk
       JOIN ticket_types t ON t.id = tk.ticket_type_id
       JOIN events e ON e.id = t.event_id
      WHERE tk.id = $1`,
    [ticketId],
  );
  return (rows[0] ?? null) as
    | { holder_name: string; used_at: Date | null; type_name: string; event_name: string }
    | null;
}

// ---------- Admin ----------

export async function listAllEvents() {
  const { rows } = await pool.query(
    `SELECT id, name, venue, starts_at, status FROM events ORDER BY starts_at`,
  );
  return rows as { id: string; name: string; venue: string; starts_at: Date; status: string }[];
}

/** One row per ticket type: capacity, sold, held, scanned and revenue. */
export async function getSalesOverview() {
  const { rows } = await pool.query(
    `SELECT e.id AS event_id, e.name AS event_name, e.venue, e.starts_at, e.status,
            t.id AS type_id, t.name AS type_name, t.price_cents, t.currency, t.capacity,
            COALESCE(p.sold, 0)::int     AS sold,
            COALESCE(p.revenue, 0)::bigint AS revenue_cents,
            COALESCE(h.held, 0)::int     AS held,
            COALESCE(s.scanned, 0)::int  AS scanned
       FROM events e
       LEFT JOIN ticket_types t ON t.event_id = e.id
       LEFT JOIN LATERAL (
         SELECT sum(oi.quantity) AS sold, sum(oi.quantity * oi.unit_price_cents) AS revenue
           FROM order_items oi JOIN orders o ON o.id = oi.order_id
          WHERE oi.ticket_type_id = t.id AND o.status = 'paid') p ON true
       LEFT JOIN LATERAL (
         SELECT sum(oi.quantity) AS held
           FROM order_items oi JOIN orders o ON o.id = oi.order_id
          WHERE oi.ticket_type_id = t.id AND o.status = 'pending' AND o.expires_at > now()) h ON true
       LEFT JOIN LATERAL (
         SELECT count(*) AS scanned FROM tickets tk
          WHERE tk.ticket_type_id = t.id AND tk.status = 'used') s ON true
      ORDER BY e.starts_at, e.id, t.price_cents`,
  );
  return rows.map((r) => ({ ...r, revenue_cents: Number(r.revenue_cents) })) as {
    event_id: string; event_name: string; venue: string; starts_at: Date; status: string;
    type_id: string | null; type_name: string | null; price_cents: number | null; currency: string | null;
    capacity: number | null; sold: number; revenue_cents: number; held: number; scanned: number;
  }[];
}

export async function getRecentOrders(limit = 15) {
  const { rows } = await pool.query(
    `SELECT o.id, o.email, o.status, o.total_cents, o.currency, o.created_at, e.name AS event_name
       FROM orders o JOIN events e ON e.id = o.event_id
      ORDER BY o.created_at DESC LIMIT $1`,
    [limit],
  );
  return rows as {
    id: string; email: string; status: string; total_cents: number; currency: string;
    created_at: Date; event_name: string;
  }[];
}

export type NewEvent = {
  name: string;
  venue: string;
  startsAtLocal: string; // "2027-07-07T16:00", Bucharest time
  status: "draft" | "on_sale";
  currency: "EUR" | "RON";
  ticketTypes: { name: string; priceCents: number; capacity: number; maxPerOrder: number }[];
};

/** Creates the event and its ticket types together: all or nothing. */
export async function createEvent(e: NewEvent): Promise<string> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `INSERT INTO events (name, venue, starts_at, status)
       VALUES ($1, $2, $3::timestamp AT TIME ZONE 'Europe/Bucharest', $4) RETURNING id`,
      [e.name, e.venue, e.startsAtLocal, e.status],
    );
    const eventId: string = rows[0].id;
    for (const t of e.ticketTypes) {
      await client.query(
        `INSERT INTO ticket_types (event_id, name, price_cents, currency, capacity, max_per_order)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [eventId, t.name, t.priceCents, e.currency, t.capacity, t.maxPerOrder],
      );
    }
    await client.query("COMMIT");
    return eventId;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function setEventStatus(eventId: string, status: "draft" | "on_sale" | "closed") {
  const { rowCount } = await pool.query("UPDATE events SET status = $2 WHERE id = $1", [eventId, status]);
  return rowCount === 1;
}
