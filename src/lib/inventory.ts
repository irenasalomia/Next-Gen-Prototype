// Thin wrapper around the database functions in db/schema.sql.
// All the safety lives in the database; this file maps results and errors.
import { Pool } from "pg";

const globalForPg = globalThis as unknown as { pgPool?: Pool };
// Reuse one pool across hot reloads in development.
export const pool =
  globalForPg.pgPool ?? new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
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

/** Call only after verifyTicketCode() has accepted the QR. */
export async function useTicket(ticketId: string) {
  const { rows } = await pool.query("SELECT use_ticket($1) AS result", [ticketId]);
  return rows[0].result as "valid" | "already_used" | "void" | "unknown";
}
