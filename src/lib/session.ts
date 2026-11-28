// Staff sessions: signed, expiring tokens in an HttpOnly cookie. No database needed.
// Token format: "<role>.<expiresAtSeconds>.<signature>"
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type Role = "admin" | "gate";
export const SESSION_COOKIE = "staff_session";
export const SESSION_TTL_SECONDS = 12 * 60 * 60; // one shift

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return s;
}

const sign = (payload: string, key: string) => createHmac("sha256", key).update(payload).digest("base64url");

function safeEqual(a: string, b: string): boolean {
  // Hash first so different lengths don't leak through timing.
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function createSessionToken(role: Role, nowSec = Math.floor(Date.now() / 1000), key = secret()): string {
  const payload = `${role}.${nowSec + SESSION_TTL_SECONDS}`;
  return `${payload}.${sign(payload, key)}`;
}

export function verifySessionToken(
  token: string | undefined,
  nowSec = Math.floor(Date.now() / 1000),
  key = secret(),
): Role | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [role, exp, sig] = parts;
  if (role !== "admin" && role !== "gate") return null;
  if (!/^\d+$/.test(exp) || Number(exp) < nowSec) return null;
  if (!safeEqual(sig, sign(`${role}.${exp}`, key))) return null;
  return role;
}

/** Which role (if any) does this password unlock? Passwords come from environment variables. */
export function roleForPassword(given: string, env: Record<string, string | undefined> = process.env): Role | null {
  const check = (expected: string | undefined) => !!expected && expected.length >= 12 && safeEqual(given, expected);
  // Evaluate both so timing doesn't reveal which one matched.
  const isAdmin = check(env.ADMIN_PASSWORD);
  const isGate = check(env.GATE_PASSWORD);
  return isAdmin ? "admin" : isGate ? "gate" : null;
}

/** Only allow redirects to our own pages (blocks "//evil.com" and "https://..."). */
export function safeNextPath(next: string | null | undefined, fallback: string): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next;
}
