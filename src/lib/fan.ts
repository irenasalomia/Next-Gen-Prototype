// Personalisation: the For you feed, followed artists, likes, on-sale alerts, history, ratings, photos.
import { pool, transaction } from "./db";
import { sendEmail } from "./mail";

export const SERIES_NAMES: Record<string, string> = { "beach-please": "Beach, Please!", nibiru: "NIBIRU" };

// ---------- Feed ----------

export type FeedEvent = {
  id: string; name: string; venue: string; city: string; category: string; startsAt: Date; status: string;
  currency: string; fromCents: number | null; coverId: string | null; coverUrl: string | null;
  series: string | null; dateLabel: string | null; logoUrl: string | null; brandColor: string | null; featured: boolean;
  likes: number; liked: boolean; alerted: boolean; going: number; onsaleAt: Date | null;
  because: string[]; followsSeries: boolean; score: number;
  friendsGoing: Friend[]; friendsLiked: Friend[]; friendsWaiting: Friend[]; waiting: number;
};

export type Friend = { id: string; name: string };

const FRIENDS_CTE = `fr AS (SELECT CASE WHEN f.requester_id = $1::uuid THEN f.addressee_id ELSE f.requester_id END AS id
                                FROM friendships f WHERE f.status = 'accepted' AND $1::uuid IN (f.requester_id, f.addressee_id))`;

/** Friends of this user who hold a ticket for the event (JSON list of {id, name}). */
const FRIENDS_GOING = (eventCol: string) => `COALESCE((
   SELECT json_agg(DISTINCT jsonb_build_object('id', u.id, 'name', COALESCE(split_part(u.name, ' ', 1), split_part(u.email, '@', 1))))
     FROM tickets tk JOIN ticket_types t ON t.id = tk.ticket_type_id
     JOIN users u ON u.email = lower(tk.holder_email)
    WHERE t.event_id = ${eventCol} AND tk.status IN ('valid', 'used', 'listed', 'transfer_pending')
      AND u.id IN (SELECT id FROM fr)), '[]')`;

const parseJson = <T,>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;

/** Opens announced events whose on-sale time has come, and emails the fans waiting for them. */
export async function openDueSales(eventId?: string): Promise<string[]> {
  const { rows } = await pool.query(`SELECT open_due_sales($1::uuid) AS id`, [eventId ?? null]);
  const ids = rows.map((r) => r.id as string).filter(Boolean);
  for (const id of ids) await sendOnSaleAlerts(id, process.env.APP_URL ?? "");
  return ids;
}

export async function feed(userId: string | null): Promise<FeedEvent[]> {
  await openDueSales();
  const { rows } = await pool.query(
    `WITH ${FRIENDS_CTE},
          fa AS (SELECT a.name, a.series, a.position FROM user_artists ua JOIN artists a ON a.id = ua.artist_id WHERE ua.user_id = $1::uuid),
          fs AS (SELECT series FROM user_series WHERE user_id = $1::uuid)
     SELECT e.id, e.name, e.venue, e.city, e.category, e.starts_at, e.status, e.currency, e.cover_url,
            e.series, e.date_label, e.logo_url, e.brand_color, e.featured, e.onsale_at,
            ${FRIENDS_GOING("e.id")} AS friends_going,
            COALESCE((SELECT json_agg(jsonb_build_object('id', u.id, 'name', COALESCE(split_part(u.name, ' ', 1), split_part(u.email, '@', 1))))
                        FROM event_likes l JOIN users u ON u.id = l.user_id WHERE l.event_id = e.id AND u.id IN (SELECT id FROM fr)), '[]') AS friends_liked,
            COALESCE((SELECT json_agg(jsonb_build_object('id', u.id, 'name', COALESCE(split_part(u.name, ' ', 1), split_part(u.email, '@', 1))))
                        FROM event_alerts x JOIN users u ON u.id = x.user_id WHERE x.event_id = e.id AND x.notified_at IS NULL AND u.id IN (SELECT id FROM fr)), '[]') AS friends_waiting,
            ((SELECT count(*) FROM event_alerts x WHERE x.event_id = e.id AND x.notified_at IS NULL)
             + (SELECT count(*) FROM queue_entries q WHERE q.event_id = e.id AND q.status = 'waiting'))::int AS waiting,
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
      WHERE e.status IN ('on_sale', 'announced') AND NOT e.sandbox AND e.starts_at > now() - interval '1 day'
      ORDER BY e.starts_at
      LIMIT 80`,
    [userId],
  );
  const list = rows.map((r) => {
    const because = r.because as string[];
    const friendsGoing = parseJson<Friend[]>(r.friends_going);
    const score = friendsGoing.length * 2 + (r.featured ? 2 : 0) + (r.status === "on_sale" && r.from_cents !== null ? 1 : 0) + (r.follows_series ? 3 : 0) + Math.min(because.length, 4) * 2 + (r.liked ? 1 : 0) + (r.alerted ? 1 : 0);
    return {
      id: r.id, name: r.name, venue: r.venue, city: r.city, category: r.category, startsAt: r.starts_at, status: r.status,
      currency: r.currency, fromCents: r.from_cents, coverId: r.cover_id, coverUrl: r.cover_url,
      series: r.series, dateLabel: r.date_label, logoUrl: r.logo_url, brandColor: r.brand_color, featured: r.featured,
      likes: r.likes, liked: r.liked, alerted: r.alerted, going: r.going, because, followsSeries: r.follows_series, score,
      onsaleAt: r.onsale_at, friendsGoing,
      friendsLiked: parseJson<Friend[]>(r.friends_liked), friendsWaiting: parseJson<Friend[]>(r.friends_waiting), waiting: r.waiting,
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

// ---------- Friends ----------

export async function friendsGoingTo(userId: string, eventId: string): Promise<Friend[]> {
  const { rows } = await pool.query(`WITH ${FRIENDS_CTE} SELECT ${FRIENDS_GOING("$2::uuid")} AS f`, [userId, eventId]);
  return parseJson<Friend[]>(rows[0].f);
}

export type AddFriendResult = "self" | "organiser" | "already" | "accepted" | "requested" | "invited" | "limit";

export async function addFriend(userId: string, email: string): Promise<AddFriendResult> {
  const { rows } = await pool.query(`SELECT add_friend($1, $2) AS r`, [userId, email]);
  return rows[0].r as AddFriendResult;
}

export async function claimFriendInvites(userId: string, email: string) {
  await pool.query(`SELECT claim_friend_invites($1, $2)`, [userId, email]);
}

/** accept / decline an incoming request, cancel an outgoing one, or remove a friend. */
export async function respondToFriend(userId: string, otherId: string, action: "accept" | "remove"): Promise<boolean> {
  if (action === "accept") {
    const { rowCount } = await pool.query(
      `UPDATE friendships SET status = 'accepted', accepted_at = now()
        WHERE requester_id = $2 AND addressee_id = $1 AND status = 'pending'`,
      [userId, otherId],
    );
    return rowCount === 1;
  }
  const { rowCount } = await pool.query(
    `DELETE FROM friendships WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)`,
    [userId, otherId],
  );
  return (rowCount ?? 0) > 0;
}

export async function cancelInvite(userId: string, email: string) {
  await pool.query(`DELETE FROM friend_invites WHERE requester_id = $1 AND email = lower($2)`, [userId, email]);
}

export type FriendRow = { id: string; name: string; email: string; since: Date; going: string[] };

export async function friendsOverview(userId: string) {
  const [friends, incoming, outgoing, invites] = await Promise.all([
    pool.query(
      `WITH ${FRIENDS_CTE}
       SELECT u.id, COALESCE(u.name, split_part(u.email, '@', 1)) AS name, u.email,
              (SELECT f.accepted_at FROM friendships f WHERE $1::uuid IN (f.requester_id, f.addressee_id) AND u.id IN (f.requester_id, f.addressee_id)) AS since,
              COALESCE((SELECT array_agg(DISTINCT e.name) FROM tickets tk JOIN ticket_types t ON t.id = tk.ticket_type_id
                         JOIN events e ON e.id = t.event_id
                        WHERE lower(tk.holder_email) = u.email AND tk.status IN ('valid', 'listed', 'transfer_pending')
                          AND e.starts_at > now()), '{}') AS going
         FROM users u WHERE u.id IN (SELECT id FROM fr) ORDER BY name`,
      [userId],
    ),
    pool.query(
      `SELECT u.id, COALESCE(u.name, split_part(u.email, '@', 1)) AS name, u.email FROM friendships f JOIN users u ON u.id = f.requester_id
        WHERE f.addressee_id = $1 AND f.status = 'pending' ORDER BY f.created_at DESC`,
      [userId],
    ),
    pool.query(
      `SELECT u.id, COALESCE(u.name, split_part(u.email, '@', 1)) AS name, u.email FROM friendships f JOIN users u ON u.id = f.addressee_id
        WHERE f.requester_id = $1 AND f.status = 'pending' ORDER BY f.created_at DESC`,
      [userId],
    ),
    pool.query(`SELECT email FROM friend_invites WHERE requester_id = $1 ORDER BY created_at DESC`, [userId]),
  ]);
  type P = { id: string; name: string; email: string };
  return {
    friends: friends.rows.map((r) => ({ id: r.id, name: r.name, email: r.email, since: r.since, going: r.going })) as FriendRow[],
    incoming: incoming.rows as P[],
    outgoing: outgoing.rows as P[],
    invites: invites.rows.map((r) => r.email as string),
  };
}

/** You can see a profile photo if it's yours, or the person is a friend or has asked to be one. */
export async function canSeePhoto(viewerId: string, ownerId: string): Promise<boolean> {
  if (viewerId === ownerId) return true;
  const { rows } = await pool.query(
    `SELECT 1 FROM friendships WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)`,
    [viewerId, ownerId],
  );
  return rows.length > 0;
}

export type Activity = { friendId: string; friendName: string; eventId: string; eventName: string; tickets: number; at: Date };

/** What friends did lately: tickets they got in the last 30 days (newest first). */
export async function friendActivity(userId: string): Promise<Activity[]> {
  const { rows } = await pool.query(
    `WITH ${FRIENDS_CTE}
     SELECT u.id AS friend_id, COALESCE(split_part(u.name, ' ', 1), split_part(u.email, '@', 1)) AS friend_name,
            e.id AS event_id, e.name AS event_name, count(*)::int AS tickets, max(tk.issued_at) AS at
       FROM tickets tk JOIN ticket_types t ON t.id = tk.ticket_type_id JOIN events e ON e.id = t.event_id
       JOIN users u ON u.email = lower(tk.holder_email)
      WHERE u.id IN (SELECT id FROM fr) AND tk.status <> 'void' AND tk.issued_at > now() - interval '30 days'
        AND e.starts_at > now() AND NOT e.sandbox
      GROUP BY u.id, e.id ORDER BY max(tk.issued_at) DESC LIMIT 10`,
    [userId],
  );
  return rows.map((r) => ({ friendId: r.friend_id, friendName: r.friend_name, eventId: r.event_id, eventName: r.event_name, tickets: r.tickets, at: r.at }));
}
