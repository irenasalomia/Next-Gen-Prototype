// Thin wrapper around the database functions in db/schema.sql.
// All the safety lives in the database; this file only maps errors to clear results.
// Uses the `pg` package (npm install pg).
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });

export type CartItem = { ticketTypeId: string; quantity: number; holderNames: string[] };

export type ReserveResult =
  | { ok: true; orderId: string }
  | { ok: false; reason: "SOLD_OUT" | "NOT_ON_SALE" | "BAD_REQUEST" };

export async function reserveTickets(
  eventId: string,
  email: string,
  idempotencyKey: string,
  items: CartItem[],
): Promise<ReserveResult> {
  const payload = items.map((i) => ({
    ticket_type_id: i.ticketTypeId,
    quantity: i.quantity,
    holder_names: i.holderNames,
  }));
  try {
    const { rows } = await pool.query(
      "SELECT reserve_tickets($1, $2, $3, $4::jsonb) AS order_id",
      [eventId, email, idempotencyKey, JSON.stringify(payload)],
    );
    return { ok: true, orderId: rows[0].order_id };
  } catch (err: any) {
    const known = ["SOLD_OUT", "NOT_ON_SALE", "BAD_REQUEST"] as const;
    const reason = known.find((k) => err?.message === k);
    if (reason) return { ok: false, reason };
    throw err;
  }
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
