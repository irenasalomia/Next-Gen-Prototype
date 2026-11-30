// Fan-side data access. All safety rules live in the database functions (db/schema.sql);
// this file runs queries and maps the results.
import { pool } from "./db";

// ---------- Discover ----------

export type EventCard = {
  id: string; name: string; venue: string; city: string; category: string;
  startsAt: Date; currency: string; fromCents: number | null; coverId: string | null; coverUrl: string | null;
};

export async function listEvents(opts: { q?: string; category?: string } = {}): Promise<EventCard[]> {
  const params: unknown[] = [];
  let where = "e.status = 'on_sale' AND NOT e.sandbox";
  if (opts.category) { params.push(opts.category); where += ` AND e.category = $${params.length}`; }
  if (opts.q) {
    params.push(`%${opts.q.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
    where += ` AND (e.name ILIKE $${params.length} OR e.venue ILIKE $${params.length} OR e.city ILIKE $${params.length})`;
  }
  const { rows } = await pool.query(
    `SELECT e.id, e.name, e.venue, e.city, e.category, e.starts_at, e.currency, e.cover_url,
            (SELECT min(current_price(t.price_cents, t.reserved, t.capacity, e.dynamic_pricing))
               FROM ticket_types t WHERE t.event_id = e.id AND t.reserved < t.capacity) AS from_cents,
            (SELECT p.id FROM event_photos p WHERE p.event_id = e.id ORDER BY p.position LIMIT 1) AS cover_id
       FROM events e WHERE ${where} ORDER BY e.starts_at LIMIT 60`,
    params,
  );
  return rows.map((r) => ({
    id: r.id, name: r.name, venue: r.venue, city: r.city, category: r.category, startsAt: r.starts_at,
    currency: r.currency, fromCents: r.from_cents, coverId: r.cover_id, coverUrl: r.cover_url,
  }));
}

// ---------- Event page ----------

export type EventDetail = {
  id: string; name: string; venue: string; city: string; description: string; category: string;
  startsAt: Date; status: string; currency: string;
  allowTransfers: boolean; allowResale: boolean; dynamicPricing: boolean;
  photoIds: string[]; coverUrl: string | null;
  series: string | null; dateLabel: string | null; logoUrl: string | null; brandColor: string | null; onsaleAt: Date | null;
  queueEnabled: boolean; sandbox: boolean;
  ticketTypes: { id: string; name: string; priceCents: number; basePriceCents: number; remaining: number;
                 capacity: number; reserved: number; maxPerOrder: number }[];
  listings: { id: string; typeName: string; priceCents: number; faceValueCents: number }[];
};

export async function getEvent(eventId: string): Promise<EventDetail | null> {
  const { rows } = await pool.query(`SELECT * FROM events WHERE id = $1`, [eventId]);
  const e = rows[0];
  if (!e) return null;
  const [types, photos, listings] = await Promise.all([
    pool.query(
      `SELECT id, name, price_cents, capacity, reserved, max_per_order,
              current_price(price_cents, reserved, capacity, $2) AS price_now
         FROM ticket_types WHERE event_id = $1 ORDER BY price_cents, name`,
      [eventId, e.dynamic_pricing],
    ),
    pool.query(`SELECT id FROM event_photos WHERE event_id = $1 ORDER BY position`, [eventId]),
    pool.query(
      `SELECT l.id, t.name AS type_name, l.price_cents, tk.face_value_cents
         FROM resale_listings l JOIN tickets tk ON tk.id = l.ticket_id JOIN ticket_types t ON t.id = tk.ticket_type_id
        WHERE t.event_id = $1 AND l.status = 'listed' ORDER BY l.price_cents LIMIT 20`,
      [eventId],
    ),
  ]);
  return {
    id: e.id, name: e.name, venue: e.venue, city: e.city, description: e.description, category: e.category,
    startsAt: e.starts_at, status: e.status, currency: e.currency,
    allowTransfers: e.allow_transfers, allowResale: e.allow_resale, dynamicPricing: e.dynamic_pricing,
    photoIds: photos.rows.map((p) => p.id), coverUrl: e.cover_url,
    series: e.series, dateLabel: e.date_label, logoUrl: e.logo_url, brandColor: e.brand_color, onsaleAt: e.onsale_at,
    queueEnabled: e.queue_enabled, sandbox: e.sandbox,
    ticketTypes: types.rows.map((t) => ({
      id: t.id, name: t.name, priceCents: t.price_now, basePriceCents: t.price_cents,
      remaining: t.capacity - t.reserved, capacity: t.capacity, reserved: t.reserved, maxPerOrder: t.max_per_order,
    })),
    listings: listings.rows.map((l) => ({ id: l.id, typeName: l.type_name, priceCents: l.price_cents, faceValueCents: l.face_value_cents })),
  };
}

export async function getPhoto(photoId: string) {
  const { rows } = await pool.query(`SELECT mime, data FROM event_photos WHERE id = $1`, [photoId]);
  return (rows[0] ?? null) as { mime: string; data: Buffer } | null;
}

// ---------- Buying ----------

type DbErrorCode = "SOLD_OUT" | "NOT_ON_SALE" | "BAD_REQUEST";
const dbCode = (err: unknown): DbErrorCode | null => {
  const m = (err as { message?: string })?.message;
  return m === "SOLD_OUT" || m === "NOT_ON_SALE" || m === "BAD_REQUEST" ? m : null;
};

export async function reserveTickets(
  eventId: string, idempotencyKey: string, items: { ticketTypeId: string; quantity: number }[], channel: "web" | "app" = "web",
): Promise<{ ok: true; orderId: string } | { ok: false; reason: DbErrorCode }> {
  const payload = JSON.stringify(items.map((i) => ({ ticket_type_id: i.ticketTypeId, quantity: i.quantity })));
  try {
    const { rows } = await pool.query("SELECT reserve_tickets($1, $2, $3::jsonb, $4) AS id", [eventId, idempotencyKey, payload, channel]);
    return { ok: true, orderId: rows[0].id };
  } catch (err) {
    const reason = dbCode(err);
    if (reason) return { ok: false, reason };
    throw err;
  }
}

export type OrderView = {
  id: string; eventId: string; kind: "primary" | "resale"; email: string | null; status: string;
  totalCents: number; currency: string; expiresAt: Date; checkoutUrl: string | null;
  eventName: string; venue: string; city: string; startsAt: Date; holderName: string | null;
};

export async function getOrder(orderId: string): Promise<OrderView | null> {
  const { rows } = await pool.query(
    `SELECT o.*, e.name AS event_name, e.venue, e.city, e.starts_at
       FROM orders o JOIN events e ON e.id = o.event_id WHERE o.id = $1`,
    [orderId],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id, eventId: r.event_id, kind: r.kind, email: r.email, status: r.status, totalCents: r.total_cents,
    currency: r.currency, expiresAt: r.expires_at, checkoutUrl: r.checkout_url,
    eventName: r.event_name, venue: r.venue, city: r.city, startsAt: r.starts_at, holderName: r.holder_name,
  };
}

export async function getOrderItems(orderId: string) {
  const { rows } = await pool.query(
    `SELECT oi.ticket_type_id, t.name, oi.quantity, oi.unit_price_cents, oi.holder_names, oi.holder_emails
       FROM order_items oi JOIN ticket_types t ON t.id = oi.ticket_type_id
      WHERE oi.order_id = $1 ORDER BY t.price_cents, t.name`,
    [orderId],
  );
  return rows.map((r) => ({
    ticketTypeId: r.ticket_type_id as string, name: r.name as string, quantity: r.quantity as number,
    unitPriceCents: r.unit_price_cents as number,
    holderNames: (r.holder_names ?? []) as string[], holderEmails: (r.holder_emails ?? []) as string[],
  }));
}

export async function setOrderDetails(
  orderId: string, email: string, items: { ticketTypeId: string; holderNames: string[]; holderEmails?: string[] }[],
): Promise<"ok" | "expired" | "bad"> {
  const payload = JSON.stringify(items.map((i) => ({
    ticket_type_id: i.ticketTypeId, holder_names: i.holderNames, holder_emails: i.holderEmails ?? [],
  })));
  try {
    const { rows } = await pool.query("SELECT set_order_details($1, $2, $3::jsonb) AS ok", [orderId, email, payload]);
    return rows[0].ok ? "ok" : "expired";
  } catch (err) {
    if (dbCode(err) === "BAD_REQUEST" || (err as { code?: string })?.code === "23514") return "bad";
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

/** Call only after verifying the Stripe webhook signature (or for free orders). */
export async function confirmPayment(orderId: string, stripeEventId: string) {
  const { rows } = await pool.query("SELECT confirm_payment($1, $2) AS result", [orderId, stripeEventId]);
  return rows[0].result as "paid" | "duplicate" | "refund_needed";
}

export async function getOrderTickets(orderId: string) {
  const { rows } = await pool.query(
    `SELECT tk.id, tk.holder_name, tk.holder_email, tk.status, t.name AS type_name
       FROM tickets tk JOIN ticket_types t ON t.id = tk.ticket_type_id
      WHERE tk.order_id = $1 AND tk.status <> 'void'
      ORDER BY tk.issued_at, tk.holder_name`,
    [orderId],
  );
  return rows as { id: string; holder_name: string; holder_email: string; status: string; type_name: string }[];
}

// ---------- Wallet ----------

export type WalletTicket = {
  id: string; holderName: string; holderEmail: string; status: string; typeName: string; faceValueCents: number;
  eventId: string; eventName: string; venue: string; city: string; startsAt: Date; currency: string;
  allowTransfers: boolean; allowResale: boolean; eventOnSale: boolean;
  transfer: { toName: string; toEmail: string; token: string } | null;
  listingPriceCents: number | null; listingHeld: boolean;
  mine: boolean; // false = bought by this user for someone else (read-only)
  dateLabel: string | null; brandColor: string | null; logoUrl: string | null;
};

export async function walletTickets(email: string): Promise<WalletTicket[]> {
  const { rows } = await pool.query(
    `SELECT tk.id, tk.holder_name, tk.holder_email, tk.status, tk.face_value_cents, t.name AS type_name,
            e.id AS event_id, e.name AS event_name, e.venue, e.city, e.starts_at, e.currency,
            e.allow_transfers, e.allow_resale, e.status AS event_status,
            e.date_label, e.brand_color, e.logo_url,
            tr.to_name, tr.to_email, tr.token,
            l.price_cents AS listing_price, l.status AS listing_status,
            lower(tk.holder_email) = $1 AS mine
       FROM tickets tk
       JOIN ticket_types t ON t.id = tk.ticket_type_id
       JOIN events e ON e.id = t.event_id
       JOIN orders o ON o.id = tk.order_id
       LEFT JOIN ticket_transfers tr ON tr.ticket_id = tk.id AND tr.status = 'pending'
       LEFT JOIN resale_listings l ON l.ticket_id = tk.id AND l.status IN ('listed', 'held')
      WHERE tk.status <> 'void' AND (lower(tk.holder_email) = $1 OR (o.email = $1 AND o.kind = 'primary'))
      ORDER BY e.starts_at, (lower(tk.holder_email) = $1) DESC, tk.issued_at`,
    [email.toLowerCase()],
  );
  return rows.map((r) => ({
    id: r.id, holderName: r.holder_name, holderEmail: r.holder_email, status: r.status, typeName: r.type_name,
    faceValueCents: r.face_value_cents, eventId: r.event_id, eventName: r.event_name, venue: r.venue, city: r.city,
    startsAt: r.starts_at, currency: r.currency, allowTransfers: r.allow_transfers, allowResale: r.allow_resale,
    eventOnSale: r.event_status === "on_sale",
    transfer: r.token ? { toName: r.to_name, toEmail: r.to_email, token: r.token } : null,
    listingPriceCents: r.listing_price, listingHeld: r.listing_status === "held", mine: r.mine,
    dateLabel: r.date_label, brandColor: r.brand_color, logoUrl: r.logo_url,
  }));
}

// ---------- Gate ----------

export type ScanResult = "valid" | "already_used" | "wrong_event" | "void" | "transfer_pending" | "listed" | "unknown";

export async function admitTicket(ticketId: string, eventId?: string) {
  const { rows } = await pool.query("SELECT use_ticket($1, $2) AS result", [ticketId, eventId ?? null]);
  return rows[0].result as ScanResult;
}

export async function getTicketInfo(ticketId: string) {
  const { rows } = await pool.query(
    `SELECT tk.holder_name, tk.used_at, t.name AS type_name, e.name AS event_name, e.id AS event_id
       FROM tickets tk JOIN ticket_types t ON t.id = tk.ticket_type_id JOIN events e ON e.id = t.event_id
      WHERE tk.id = $1`,
    [ticketId],
  );
  return (rows[0] ?? null) as { holder_name: string; used_at: Date | null; type_name: string; event_name: string; event_id: string } | null;
}

// ---------- Transfers ----------

export async function startTransfer(ticketId: string, fromEmail: string, toName: string, toEmail: string, token: string) {
  const { rows } = await pool.query("SELECT start_transfer($1, $2, $3, $4, $5) AS r", [ticketId, fromEmail, toName, toEmail, token]);
  return rows[0].r as "pending" | "not_allowed" | "same_person";
}

export async function cancelTransfer(ticketId: string, fromEmail: string) {
  const { rows } = await pool.query("SELECT cancel_transfer($1, $2) AS ok", [ticketId, fromEmail]);
  return rows[0].ok === true;
}

export async function getTransfer(token: string) {
  const { rows } = await pool.query(
    `SELECT tr.status, tr.to_name, tr.to_email, tr.from_email, t.name AS type_name,
            e.name AS event_name, e.venue, e.city, e.starts_at
       FROM ticket_transfers tr
       JOIN tickets tk ON tk.id = tr.ticket_id
       JOIN ticket_types t ON t.id = tk.ticket_type_id
       JOIN events e ON e.id = t.event_id
      WHERE tr.token = $1`,
    [token],
  );
  return (rows[0] ?? null) as {
    status: string; to_name: string; to_email: string; from_email: string; type_name: string;
    event_name: string; venue: string; city: string; starts_at: Date;
  } | null;
}

export async function acceptTransfer(token: string, email: string): Promise<string | null> {
  const { rows } = await pool.query("SELECT accept_transfer($1, $2) AS id", [token, email]);
  return rows[0].id;
}

// ---------- Resale ----------

export async function listForResale(ticketId: string, sellerEmail: string, priceCents: number) {
  const { rows } = await pool.query("SELECT list_for_resale($1, $2, $3) AS r", [ticketId, sellerEmail, priceCents]);
  return rows[0].r as "listed" | "not_allowed";
}

export async function cancelListing(ticketId: string, sellerEmail: string) {
  const { rows } = await pool.query("SELECT cancel_listing($1, $2) AS ok", [ticketId, sellerEmail]);
  return rows[0].ok === true;
}

export async function holdResale(listingId: string, email: string, holderName: string, idempotencyKey: string) {
  const { rows } = await pool.query("SELECT hold_resale($1, $2, $3, $4) AS id", [listingId, email, holderName, idempotencyKey]);
  return rows[0].id as string | null;
}

export async function getListing(listingId: string) {
  const { rows } = await pool.query(
    `SELECT l.id, l.price_cents, l.status, t.name AS type_name, e.id AS event_id, e.name AS event_name, e.currency
       FROM resale_listings l JOIN tickets tk ON tk.id = l.ticket_id
       JOIN ticket_types t ON t.id = tk.ticket_type_id JOIN events e ON e.id = t.event_id
      WHERE l.id = $1`,
    [listingId],
  );
  return (rows[0] ?? null) as { id: string; price_cents: number; status: string; type_name: string; event_id: string; event_name: string; currency: string } | null;
}
