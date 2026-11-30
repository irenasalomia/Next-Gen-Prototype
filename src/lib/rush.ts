// Rush simulator: fake fans, bots and failed payments against a hidden sandbox copy of an event,
// run through the same database functions real buyers use (see start_rush / sim_tick in schema.sql).
import { pool } from "./db";

export type RushStats = {
  eventId: string; sourceEventId: string | null; name: string; finished: boolean;
  fans: number; botsBlocked: number; joinsIgnored: number; failPct: number;
  secondsSimulated: number; waiting: number; letIn: number; soldOutTold: number;
  capacity: number; sold: number; ticketsIssued: number; oversold: number;
  paymentsOk: number; paymentsFailed: number; ticketsReturned: number;
};

export async function startRush(sourceEventId: string, o: { fans: number; bots: number; failPct: number; tickets: number }) {
  const { rows } = await pool.query(`SELECT start_rush($1, $2, $3, $4, $5) AS id`, [sourceEventId, o.fans, o.bots, o.failPct, o.tickets]);
  return rows[0].id as string;
}

export async function tick(eventId: string) {
  await pool.query(`SELECT sim_tick($1)`, [eventId]);
}

export async function rushStats(eventId: string): Promise<RushStats | null> {
  const { rows } = await pool.query(
    `SELECT r.*, e.name,
            (SELECT COALESCE(sum(capacity), 0) FROM ticket_types WHERE event_id = r.event_id)::int AS capacity,
            (SELECT COALESCE(sum(reserved), 0) FROM ticket_types WHERE event_id = r.event_id)::int AS sold,
            (SELECT count(*) FROM tickets tk JOIN ticket_types t ON t.id = tk.ticket_type_id WHERE t.event_id = r.event_id)::int AS issued,
            (SELECT count(*) FILTER (WHERE status = 'waiting') FROM queue_entries WHERE event_id = r.event_id)::int AS waiting,
            (SELECT count(*) FILTER (WHERE status IN ('admitted', 'done')) FROM queue_entries WHERE event_id = r.event_id)::int AS let_in,
            (SELECT count(*) FILTER (WHERE status = 'sold_out') FROM queue_entries WHERE event_id = r.event_id)::int AS sold_out_told
       FROM sim_runs r JOIN events e ON e.id = r.event_id WHERE r.event_id = $1`,
    [eventId],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    eventId: r.event_id, sourceEventId: r.source_event_id, name: r.name, finished: r.finished,
    fans: r.fans, botsBlocked: r.bots, joinsIgnored: r.joins_ignored, failPct: r.fail_pct,
    secondsSimulated: r.ticks * 10, waiting: r.waiting, letIn: r.let_in, soldOutTold: r.sold_out_told,
    capacity: r.capacity, sold: r.sold, ticketsIssued: r.issued, oversold: Math.max(0, r.issued - r.capacity),
    paymentsOk: r.payments_ok, paymentsFailed: r.payments_failed, ticketsReturned: r.tickets_returned,
  };
}

export async function latestRushFor(sourceEventId: string): Promise<string | null> {
  const { rows } = await pool.query(`SELECT event_id FROM sim_runs WHERE source_event_id = $1 ORDER BY started_at DESC LIMIT 1`, [sourceEventId]);
  return rows[0]?.event_id ?? null;
}

export async function deleteRush(eventId: string) {
  await pool.query(`SELECT delete_sandbox($1)`, [eventId]);
}
