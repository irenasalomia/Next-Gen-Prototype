// Signed ticket codes.
// The QR holds "<ticketId>.<signature>". Only the server knows the secret, so a
// code can't be invented or edited. Copies are stopped by use_ticket() in the
// database, which accepts each ticket once.
import { createHmac, timingSafeEqual } from "node:crypto";

const VERSION = "t1";

function sign(ticketId: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${VERSION}:${ticketId}`)
    .digest("base64url");
}

export function makeTicketCode(ticketId: string, secret: string): string {
  if (!secret || secret.length < 32) throw new Error("QR secret must be at least 32 characters");
  return `${VERSION}.${ticketId}.${sign(ticketId, secret)}`;
}

/** Returns the ticket ID if the code is genuine, otherwise null. */
export function verifyTicketCode(code: string, secret: string): string | null {
  const parts = code.trim().split(".");
  if (parts.length !== 3 || parts[0] !== VERSION) return null;
  const [, ticketId, given] = parts;
  if (!/^[0-9a-f-]{36}$/i.test(ticketId)) return null;

  const expected = Buffer.from(sign(ticketId, secret));
  const actual = Buffer.from(given);
  // Constant-time compare, so timing can't leak the signature.
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return ticketId;
}
