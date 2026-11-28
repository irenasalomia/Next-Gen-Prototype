// Personalisation: the For you feed, followed artists, likes, on-sale alerts, history, ratings, photos.
import { pool, transaction } from "./db";
import { sendEmail } from "./mail";

export const SERIES_NAMES: Record<string, string> = { "beach-please": "Beach, Please!", nibiru: "NIBIRU" };

// ---------- Feed ----------

export type FeedEvent = {
  id: string; name: string; venue: string; city: string; category: string; startsAt: Date; status: string;
  currency: string; fromCents: number | null; coverId: string | null; coverUrl: string | null;
  series: string | null; dateLabel: string | null; logoUrl: string | null; brandColor: string | null; featured: boolean;
  likes: number; liked: boolean; alerted: boolean; going: number;
  because: string[]; followsSeries: boolean; score: number;
};

export async function feed(userId: string | null): Promise<FeedEvent[]> {
  const { rows } = await pool.query(
    `WITH fa AS (SELECT a.name, a.series, a.position FROM user_artists ua JOIN artists a ON a.id = ua.artist_id WHERE ua.user_id = $1::uuid),
          fs AS (SELECT series FROM user_series WHERE user_id = $1::uuid)
     SELECT e.id, e.name, e.venue, e.city, e.category, e.starts_at, e.status, e.currency, e.cover_url,
            e.series, e.date_label, e.logo_url, e.brand_color, e.featured,
            (SELECT min(current_price(t.price_cents, t.reserved, t.capacity, e.dynamic_pricing))
               FROM ticket_types t WHERE t.event_id = e.id AND t.reserved < t.capacity) AS from_cents,
            (SELECT p.id FROM event_photos p WHERE p.event_id = e.id ORDER BY p.position LIMIT 1) AS cover_id,
            (SELECT count(*) FROM event_likes l WHERE l.event_id = e.id)::int AS likes,
            EXISTS (SELECT 1 FROM event_likes l WHERE l.event_id = e.id AND l.user_id = $1::uuid) AS liked,
            EXISTS (SELECT 1 FROM event_alerts x WHERE x.event_id = e.id AND x.user_id = $1::uuid AND x.notified_at IS NULL) AS alerted,
            (SELECT count(*) FROM tickets tk JOIN ticket_types t ON t.id = tk.ticket_type_id
              WHERE t.event_id = e.id AND tk.status <> 'void')::int AS going,
            COALESCE((SELECT array_agg(fa.name ORDER BY fa.position) FROM fa WHERE e.series = ANY (fa.series)), '{}') AS because,
            EXISTS (SELECT 1 FROM fs WHERE fs.series = e.series) AS follows_series
       FROM events e
      WHERE e.status IN ('on_sale', 'announced') AND e.starts_at > now() - interval '1 day'
      ORDER BY e.starts_at
      LIMIT 80`,
    [userId],
  );
  const list = rows.map((r) => {
    const because = r.because as string[];
    const score = (r.featured ? 2 : 0) + (r.status === "on_sale" && r.from_cents !== null ? 1 : 0) + (r.follows_series ? 3 : 0) + Math.min(because.length, 4) * 2 + (r.liked ? 1 : 0) + (r.alerted ? 1 : 0);
    return {
      id: r.id, name: r.name, venue: r.venue, city: r.city, category: r.category, startsAt: r.starts_at, status: r.status,
      currency: r.currency, fromCents: r.from_cents, coverId: r.cover_id, coverUrl: r.cover_url,
      series: r.series, dateLabel: r.date_label, logoUrl: r.logo_url, brandColor: r.brand_color, featured: r.featured,
      likes: r.likes, liked: r.liked, alerted: r.alerted, going: r.going, because, followsSeries: r.follows_series, score,
    } satisfies FeedEvent;
  });
  // Most relevant first; ties keep date order.
  return list.map((e, i) => ({ e, i })).sort((a, b) => b.e.score - a.e.score || a.i - b.i).map((x) => x.e);
}

// ---------- Artists ----------

export type Artist = { id: string; name: string; origin: "ro" | "intl"; genre: string; knownFor: string; photoUrl: string | null; followed: boolean };

export async function artists(userId: string | null): Promise<Artist[]> {
  const { rows } = await pool.query(
    `SELECT a.id, a.name, a.origin, a.genre, a.known_for, a.photo_url,
            EXISTS (SELECT 1 FROM user_artists ua WHERE ua.artist_id = a.id AND ua.user_id = $1::uuid) AS followed
       FROM artists a ORDER BY a.position, a.name`,
    [userId],
  );
  return rows.map((r) => ({ id: r.id, name: r.name, origin: r.origin, genre: r.genre, knownFor: r.known_for, photoUrl: r.photo_url, followed: r.followed }));
}

export async function followedSeries(userId: string): Promise<string[]> {
  const { rows } = await pool.query(`SELECT series FROM user_series WHERE user_id = $1 ORDER BY series`, [userId]);
  return rows.map((r) => r.series as string);
}

/** Replaces the artists and festivals a fan follows, and marks sign-up as done. */
export async function saveFollows(userId: string, artistIds: string[], series: string[]) {
  await transaction(async (c) => {
    await c.query(`DELETE FROM user_artists WHERE user_id = $1`, [userId]);
    await c.query(`DELETE FROM user_series WHERE user_id = $1`, [userId]);
    if (artistIds.length) {
      await c.query(
        `INSERT INTO user_artists (user_id, artist_id) SELECT $1, a.id FROM artists a WHERE a.id = ANY ($2::uuid[]) ON CONFLICT DO NOTHING`,
        [userId, artistIds],
      );
    }
    const known = series.filter((s) => s in SERIES_NAMES);
    if (known.length) {
      await c.query(`INSERT INTO user_series (user_id, series) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`, [userId, known]);
    }
    await c.query(`UPDATE users SET onboarded_at = COALESCE(onboarded_at, now()) WHERE id = $1`, [userId]);
  });
}

// ---------- Likes and alerts ----------

export async function setLike(userId: string, eventId: string, on: boolean) {
  if (on) await pool.query(`INSERT INTO event_likes (user_id, event_id) SELECT $1, id FROM events WHERE id = $2 AND status <> 'draft' ON CONFLICT DO NOTHING`, [userId, eventId]);
  else await pool.query(`DELETE FROM event_likes WHERE user_id = $1 AND event_id = $2`, [userId, eventId]);
  const { rows } = await pool.query(`SELECT count(*)::int AS n FROM event_likes WHERE event_id = $1`, [eventId]);
  return rows[0].n as number;
}

export async function setAlert(userId: string, eventId: string, on: boolean) {
  if (on) {
    await pool.query(
      `INSERT INTO event_alerts (user_id, event_id) SELECT $1, id FROM events WHERE id = $2 AND status <> 'draft'
       ON CONFLICT (user_id, event_id) DO UPDATE SET notified_at = NULL, created_at = now()`,
      [userId, eventId],
    );
  } else {
    await pool.query(`DELETE FROM event_alerts WHERE user_id = $1 AND event_id = $2`, [userId, eventId]);
  }
}

/** Emails everyone waiting for this event, once. Called when an organiser puts it on sale. */
export async function sendOnSaleAlerts(eventId: string, baseUrl: string): Promise<number> {
  const { rows } = await pool.query(
    `UPDATE event_alerts x SET notified_at = now()
       FROM users u, events e
      WHERE x.event_id = $1 AND x.notified_at IS NULL AND u.id = x.user_id AND e.id = x.event_id AND e.status = 'on_sale'
      RETURNING u.email, e.name`,
    [eventId],
  );
  for (const r of rows) {
    await sendEmail(r.email, `Tickets are on sale: ${r.name}`, [
      `You asked us to tell you when tickets for ${r.name} go on sale. They're on sale now.`,
    ], { url: `${baseUrl}/events/${eventId}`, label: "Get tickets" });
  }
  return rows.length;
}

// ---------- My account ----------

export async function favouriteEvents(userId: string) {
  const { rows } = await pool.query(
    `SELECT e.id, e.name, e.venue, e.city, e.starts_at, e.status, e.date_label, e.brand_color, e.logo_url, e.category, e.cover_url,
            (SELECT p.id FROM event_photos p WHERE p.event_id = e.id ORDER BY p.position LIMIT 1) AS cover_id,
            (l.user_id IS NOT NULL) AS liked, (x.user_id IS NOT NULL AND x.notified_at IS NULL) AS alerted
       FROM events e
       LEFT JOIN event_likes l ON l.event_id = e.id AND l.user_id = $1
       LEFT JOIN event_alerts x ON x.event_id = e.id AND x.user_id = $1
      WHERE (l.user_id IS NOT NULL OR x.user_id IS NOT NULL) AND e.status <> 'draft'
      ORDER BY e.starts_at`,
    [userId],
  );
  return rows.map((r) => ({
    id: r.id as string, name: r.name as string, venue: r.venue as string, city: r.city as string, startsAt: r.starts_at as Date,
    status: r.status as string, dateLabel: r.date_label as string | null, brandColor: r.brand_color as string | null,
    logoUrl: r.logo_url as string | null, category: r.category as string, coverUrl: r.cover_url as string | null,
    coverId: r.cover_id as string | null, liked: r.liked as boolean, alerted: r.alerted as boolean,
  }));
}

export type PastEvent = {
  eventId: string; name: string; venue: string; city: string; startsAt: Date; checkedInAt: Date | null;
  tickets: number; stars: number | null; brandColor: string | null;
};

/** Events this person had a ticket for that have happened, or where they were scanned in. */
export async function history(userId: string, email: string): Promise<PastEvent[]> {
  const { rows } = await pool.query(
    `SELECT e.id, e.name, e.venue, e.city, e.starts_at, e.brand_color,
            min(tk.used_at) AS checked_in_at, count(*)::int AS tickets, r.stars
       FROM tickets tk
       JOIN ticket_types t ON t.id = tk.ticket_type_id
       JOIN events e ON e.id = t.event_id
       LEFT JOIN event_ratings r ON r.event_id = e.id AND r.user_id = $1
      WHERE lower(tk.holder_email) = $2
        AND (tk.status = 'used' OR (tk.status = 'valid' AND e.starts_at < now()))
      GROUP BY e.id, r.stars
      ORDER BY e.starts_at DESC`,
    [userId, email.toLowerCase()],
  );
  return rows.map((r) => ({
    eventId: r.id, name: r.name, venue: r.venue, city: r.city, startsAt: r.starts_at, checkedInAt: r.checked_in_at,
    tickets: r.tickets, stars: r.stars, brandColor: r.brand_color,
  }));
}

export async function rateEvent(userId: string, eventId: string, stars: number): Promise<boolean> {
  const { rows } = await pool.query(`SELECT rate_event($1, $2, $3) AS ok`, [userId, eventId, stars]);
  return rows[0].ok === true;
}

// ---------- Profile photos ----------

export async function getUserPhoto(userId: string) {
  const { rows } = await pool.query(`SELECT mime, data, updated_at FROM user_photos WHERE user_id = $1`, [userId]);
  return (rows[0] ?? null) as { mime: string; data: Buffer; updated_at: Date } | null;
}

export async function setUserPhoto(userId: string, mime: string, data: Buffer) {
  await pool.query(
    `INSERT INTO user_photos (user_id, mime, data) VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, updated_at = now()`,
    [userId, mime, data],
  );
}

export async function deleteUserPhoto(userId: string) {
  await pool.query(`DELETE FROM user_photos WHERE user_id = $1`, [userId]);
}
