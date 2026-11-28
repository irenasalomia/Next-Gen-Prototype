// Live ticket codes: the QR changes every 10 seconds, so a screenshot stops working.
//
// Each ticket has its own key: HMAC(QR_SECRET, ticket id). The owner's phone gets that key
// with the wallet page and makes the code itself, which means it keeps working without signal:
//     t2.<ticketId>.<window>.<mac>      window = seconds since 1970 / 10
//     mac = HMAC-SHA256(key, "<ticketId>.<window>"), first 22 base64url characters
// The gate rebuilds the key from QR_SECRET and accepts only a code from the last ~30 seconds.
// Copies are still stopped by use_ticket() in the database, which lets each ticket in once.
import { createHmac, timingSafeEqual } from "node:crypto";

export const STEP_SECONDS = 10;
const PAST_WINDOWS = 3;   // a code stays good for up to ~30s (slow scans, phone clocks a little behind)
const FUTURE_WINDOWS = 1; // phone clocks a little ahead

export const windowAt = (ms: number) => Math.floor(ms / 1000 / STEP_SECONDS);

function checkSecret(secret: string) {
  if (!secret || secret.length < 32) throw new Error("QR secret must be at least 32 characters");
}

/** The per-ticket key, sent only to the ticket's owner. */
export function ticketKey(ticketId: string, secret: string): string {
  checkSecret(secret);
  return createHmac("sha256", secret).update(`ticket-key:v2:${ticketId}`).digest("base64url");
}

function mac(key: string, ticketId: string, window: number): string {
  return createHmac("sha256", Buffer.from(key, "base64url")).update(`${ticketId}.${window}`).digest("base64url").slice(0, 22);
}

/** Same code the phone shows. Used by tests and the load tools. */
export function codeAt(ticketId: string, secret: string, ms = Date.now()): string {
  const w = windowAt(ms);
  return `t2.${ticketId}.${w}.${mac(ticketKey(ticketId, secret), ticketId, w)}`;
}

export type CodeCheck = { ok: true; ticketId: string } | { ok: false; reason: "invalid" | "expired" };

export function verifyTicketCode(code: string, secret: string, nowMs = Date.now()): CodeCheck {
  checkSecret(secret);
  const parts = code.trim().split(".");
  if (parts.length !== 4 || parts[0] !== "t2") return { ok: false, reason: "invalid" };
  const [, ticketId, w, given] = parts;
  if (!/^[0-9a-f-]{36}$/i.test(ticketId) || !/^\d{1,12}$/.test(w)) return { ok: false, reason: "invalid" };
  const window = Number(w);

  const expected = Buffer.from(mac(ticketKey(ticketId, secret), ticketId, window));
  const actual = Buffer.from(given);
  // Constant-time compare, so timing can't leak the code.
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return { ok: false, reason: "invalid" };

  const now = windowAt(nowMs);
  if (window < now - PAST_WINDOWS || window > now + FUTURE_WINDOWS) return { ok: false, reason: "expired" };
  return { ok: true, ticketId };
}
