// Virtual queue (see db/schema.sql: join_queue, open_queue, advance_queue).
import { pool } from "./db";

export type QueueStatus = {
  state: "none" | "early" | "waiting" | "admitted" | "done" | "expired" | "sold_out";
  position: number | null;   // your place in line
  ahead: number;             // people still in front of you
  waiting: number;           // everyone waiting
  rate: number;              // fans let in per minute
  opensAt: string | null;    // when the sale opens (while early)
  expiresAt: string | null;  // when your turn ends (when admitted)
};

export async function joinQueue(eventId: string, userId: string) {
  await pool.query(`SELECT join_queue($1::uuid, $2::text, $3::uuid)`, [eventId, userId, userId]);
}

/** Reading the status also moves the line forward (only one caller at a time does the work). */
export async function queueStatus(eventId: string, userId: string): Promise<QueueStatus> {
  await pool.query(`SELECT advance_queue($1)`, [eventId]);
  const { rows } = await pool.query(
    `SELECT q.position, q.status, q.expires_at, e.queue_rate, e.onsale_at, e.status AS event_status,
            (SELECT count(*) FROM queue_entries w WHERE w.event_id = $1 AND w.status = 'waiting')::int AS waiting,
            (SELECT count(*) FROM queue_entries w WHERE w.event_id = $1 AND w.status = 'waiting' AND w.position < q.position)::int AS ahead
       FROM events e LEFT JOIN queue_entries q ON q.event_id = e.id AND q.subject = $2
      WHERE e.id = $1`,
    [eventId, userId],
  );
  const r = rows[0];
  if (!r) return { state: "none", position: null, ahead: 0, waiting: 0, rate: 0, opensAt: null, expiresAt: null };
  let state: QueueStatus["state"] = "none";
  if (r.status === "waiting") state = r.position === null ? "early" : "waiting";
  else if (r.status === "admitted") state = new Date(r.expires_at).getTime() > Date.now() ? "admitted" : "expired";
  else if (r.status) state = r.status;
  return {
    state, position: r.position === null ? null : Number(r.position), ahead: r.ahead, waiting: r.waiting, rate: r.queue_rate,
    opensAt: r.onsale_at ? new Date(r.onsale_at).toISOString() : null,
    expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
  };
}

/** Only fans whose turn it is may hold tickets for a queued event. */
export async function mayBuy(eventId: string, userId: string | null): Promise<boolean> {
  const { rows } = await pool.query(`SELECT queue_enabled FROM events WHERE id = $1`, [eventId]);
  if (!rows[0]?.queue_enabled) return true;
  if (!userId) return false;
  const { rowCount } = await pool.query(
    `SELECT 1 FROM queue_entries WHERE event_id = $1 AND subject = $2 AND status = 'admitted' AND expires_at > now()`,
    [eventId, userId],
  );
  return rowCount === 1;
}
