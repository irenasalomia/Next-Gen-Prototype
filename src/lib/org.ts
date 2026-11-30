// Organiser-side data access: events, photos, settings, live insights, saved charts.
import { pool, transaction } from "./db";
import type { Currency } from "./money";

// ---------- Events ----------

export type NewEventInput = {
  name: string; venue: string; city: string; description: string;
  category: "festival" | "concert" | "comedy" | "family" | "other";
  startsAtLocal: string; currency: Currency; publish: boolean;
  allowTransfers: boolean; allowResale: boolean; dynamicPricing: boolean; maxPerOrder: number;
  ticketTypes: { name: string; priceCents: number; capacity: number }[];
};

/** Creates the event and its ticket types together: all or nothing. */
export async function createEvent(organiserId: string, e: NewEventInput): Promise<string> {
  return transaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO events (organiser_id, name, venue, city, description, category, starts_at, status, currency,
                           allow_transfers, allow_resale, dynamic_pricing)
       VALUES ($1, $2, $3, $4, $5, $6, $7::timestamp AT TIME ZONE 'Europe/Bucharest', $8, $9, $10, $11, $12)
       RETURNING id`,
      [organiserId, e.name, e.venue, e.city, e.description, e.category, e.startsAtLocal,
       e.publish ? "on_sale" : "draft", e.currency, e.allowTransfers, e.allowResale, e.dynamicPricing],
    );
    const eventId: string = rows[0].id;
    for (const t of e.ticketTypes) {
      await client.query(
        `INSERT INTO ticket_types (event_id, name, price_cents, capacity, max_per_order) VALUES ($1, $2, $3, $4, $5)`,
        [eventId, t.name, t.priceCents, t.capacity, e.maxPerOrder],
      );
    }
    return eventId;
  });
}

export async function myEvents(organiserId: string) {
  const { rows } = await pool.query(
    `SELECT id, name, starts_at, status, currency, allow_transfers, allow_resale, dynamic_pricing, onsale_at, sandbox
       FROM events WHERE organiser_id = $1 ORDER BY sandbox, starts_at`,
    [organiserId],
  );
  return rows.map((r) => ({
    id: r.id as string, name: r.name as string, startsAt: r.starts_at as Date, status: r.status as string,
    currency: r.currency as Currency, allowTransfers: r.allow_transfers as boolean,
    allowResale: r.allow_resale as boolean, dynamicPricing: r.dynamic_pricing as boolean,
    onsaleAt: r.onsale_at ? new Date(r.onsale_at).toISOString() : null, sandbox: r.sandbox as boolean,
  }));
}

export async function updateEventSettings(
  eventId: string,
  s: { status?: string; allowTransfers?: boolean; allowResale?: boolean; dynamicPricing?: boolean; onsaleAt?: string | null },
) {
  if (s.onsaleAt !== undefined) {
    await pool.query(`UPDATE events SET onsale_at = $2 WHERE id = $1`, [eventId, s.onsaleAt]);
  }
  const { rowCount } = await pool.query(
    `UPDATE events SET status = COALESCE($2, status),
                       allow_transfers = COALESCE($3, allow_transfers),
                       allow_resale = COALESCE($4, allow_resale),
                       dynamic_pricing = COALESCE($5, dynamic_pricing)
      WHERE id = $1`,
    [eventId, s.status ?? null, s.allowTransfers ?? null, s.allowResale ?? null, s.dynamicPricing ?? null],
  );
  return rowCount === 1;
}

// ---------- Photos ----------

export async function addPhoto(eventId: string, mime: string, data: Buffer): Promise<string | null> {
  return transaction(async (client) => {
    // Lock the event row so two uploads at once can't take the same position.
    await client.query("SELECT 1 FROM events WHERE id = $1 FOR UPDATE", [eventId]);
    const { rows: c } = await client.query(
      "SELECT count(*)::int AS n, COALESCE(max(position) + 1, 0) AS next FROM event_photos WHERE event_id = $1",
      [eventId],
    );
    if (c[0].n >= 8) return null;
    const { rows } = await client.query(
      "INSERT INTO event_photos (event_id, position, mime, data) VALUES ($1, $2, $3, $4) RETURNING id",
      [eventId, c[0].next, mime, data],
    );
    return rows[0].id as string;
  });
}

// ---------- Insights ----------

const TZ = "Europe/Bucharest";

export async function insightsSummary(eventId: string) {
  const [kpi, types, daily] = await Promise.all([
    pool.query(
      `SELECT
         COALESCE(sum(oi.quantity * oi.unit_price_cents) FILTER (WHERE o.status = 'paid'), 0)::bigint AS revenue,
         COALESCE(sum(oi.quantity * oi.unit_price_cents) FILTER (WHERE o.status = 'paid'
             AND (o.paid_at AT TIME ZONE '${TZ}')::date = (now() AT TIME ZONE '${TZ}')::date), 0)::bigint AS revenue_today,
         COALESCE(sum(oi.quantity) FILTER (WHERE o.status = 'paid'), 0)::int AS sold,
         COALESCE(sum(oi.quantity) FILTER (WHERE o.status = 'paid'
             AND (o.paid_at AT TIME ZONE '${TZ}')::date = (now() AT TIME ZONE '${TZ}')::date), 0)::int AS sold_today,
         COALESCE(sum(oi.quantity) FILTER (WHERE o.status = 'pending' AND o.expires_at > now()), 0)::int AS held,
         (SELECT count(*) FROM tickets tk JOIN ticket_types t ON t.id = tk.ticket_type_id
           WHERE t.event_id = $1 AND tk.status = 'used')::int AS checked_in,
         (SELECT count(*) FROM resale_listings l JOIN tickets tk ON tk.id = l.ticket_id
            JOIN ticket_types t ON t.id = tk.ticket_type_id
           WHERE t.event_id = $1 AND l.status = 'sold')::int AS resold
       FROM orders o JOIN order_items oi ON oi.order_id = o.id
      WHERE o.event_id = $1 AND o.kind = 'primary'`,
      [eventId],
    ),
    pool.query(
      `SELECT t.id, t.name, t.capacity, t.reserved, t.price_cents,
              COALESCE(sum(oi.quantity) FILTER (WHERE o.status = 'paid'), 0)::int AS sold,
              COALESCE(sum(oi.quantity) FILTER (WHERE o.status = 'pending' AND o.expires_at > now()), 0)::int AS held
         FROM ticket_types t
         LEFT JOIN order_items oi ON oi.ticket_type_id = t.id
         LEFT JOIN orders o ON o.id = oi.order_id
        WHERE t.event_id = $1
        GROUP BY t.id ORDER BY t.price_cents, t.name`,
      [eventId],
    ),
    pool.query(
      `SELECT to_char(d, 'YYYY-MM-DD') AS day, COALESCE(sum(oi.quantity), 0)::int AS tickets
         FROM generate_series((now() AT TIME ZONE '${TZ}')::date - 13, (now() AT TIME ZONE '${TZ}')::date, interval '1 day') d
         LEFT JOIN orders o ON o.event_id = $1 AND o.status = 'paid' AND o.kind = 'primary'
                           AND (o.paid_at AT TIME ZONE '${TZ}')::date = d::date
         LEFT JOIN order_items oi ON oi.order_id = o.id
        GROUP BY d ORDER BY d`,
      [eventId],
    ),
  ]);
  const k = kpi.rows[0];
  const capacity = types.rows.reduce((a, t) => a + t.capacity, 0);
  const reserved = types.rows.reduce((a, t) => a + t.reserved, 0);
  return {
    revenueCents: Number(k.revenue), revenueTodayCents: Number(k.revenue_today),
    sold: k.sold, soldToday: k.sold_today, held: k.held, checkedIn: k.checked_in, resold: k.resold,
    capacity, left: capacity - reserved,
    types: types.rows.map((t) => ({
      id: t.id as string, name: t.name as string, capacity: t.capacity as number,
      sold: t.sold as number, held: t.held as number, left: (t.capacity - t.reserved) as number,
    })),
    daily: daily.rows as { day: string; tickets: number }[],
  };
}

export type Measure = "tickets" | "revenue" | "orders";
export type Dimension = "type" | "day" | "weekday" | "hour" | "channel";

// Each dimension: SQL label expression + sort key. Only these fixed strings reach the query.
const DIMENSIONS: Record<Dimension, { label: string; sort: string }> = {
  type: { label: "t.name", sort: "min(t.price_cents)" },
  day: { label: `to_char(o.paid_at AT TIME ZONE '${TZ}', 'DD Mon')`, sort: `min((o.paid_at AT TIME ZONE '${TZ}')::date)` },
  weekday: { label: `to_char(o.paid_at AT TIME ZONE '${TZ}', 'Dy')`, sort: `min(extract(isodow FROM o.paid_at AT TIME ZONE '${TZ}'))` },
  hour: {
    label: `CASE WHEN extract(hour FROM o.paid_at AT TIME ZONE '${TZ}') < 6 THEN '00–06'
                 WHEN extract(hour FROM o.paid_at AT TIME ZONE '${TZ}') < 12 THEN '06–12'
                 WHEN extract(hour FROM o.paid_at AT TIME ZONE '${TZ}') < 18 THEN '12–18' ELSE '18–24' END`,
    sort: `min(extract(hour FROM o.paid_at AT TIME ZONE '${TZ}'))`,
  },
  channel: { label: "CASE o.channel WHEN 'app' THEN 'App' ELSE 'Website' END", sort: "min(o.channel)" },
};
const MEASURES: Record<Measure, string> = {
  tickets: "sum(oi.quantity)",
  revenue: "sum(oi.quantity * oi.unit_price_cents)",
  orders: "count(DISTINCT o.id)",
};

export async function breakdown(eventId: string, measure: Measure, dimension: Dimension) {
  const d = DIMENSIONS[dimension];
  const m = MEASURES[measure];
  if (!d || !m) throw new Error("Unknown chart option");
  const { rows } = await pool.query(
    `SELECT ${d.label} AS label, ${m}::bigint AS value
       FROM orders o JOIN order_items oi ON oi.order_id = o.id JOIN ticket_types t ON t.id = oi.ticket_type_id
      WHERE o.event_id = $1 AND o.status = 'paid' AND o.kind = 'primary'
      GROUP BY 1 ORDER BY ${d.sort}
      LIMIT 60`,
    [eventId],
  );
  return rows.map((r) => ({ label: String(r.label), value: Number(r.value) }));
}

// ---------- Saved charts ----------

export async function listCharts(userId: string, eventId: string) {
  const { rows } = await pool.query(
    `SELECT id, measure, dimension, kind FROM saved_charts WHERE user_id = $1 AND event_id = $2 ORDER BY created_at`,
    [userId, eventId],
  );
  return rows as { id: string; measure: Measure; dimension: Dimension; kind: "bars" | "line" }[];
}

export async function saveChart(userId: string, eventId: string, measure: Measure, dimension: Dimension, kind: "bars" | "line") {
  const { rows } = await pool.query(
    `INSERT INTO saved_charts (user_id, event_id, measure, dimension, kind) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [userId, eventId, measure, dimension, kind],
  );
  return rows[0].id as string;
}

export async function deleteChart(userId: string, chartId: string) {
  const { rowCount } = await pool.query(`DELETE FROM saved_charts WHERE id = $1 AND user_id = $2`, [chartId, userId]);
  return rowCount === 1;
}
