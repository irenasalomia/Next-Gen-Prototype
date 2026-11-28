// Signed, expiring session tokens in HttpOnly cookies. No session table needed.
// Token format: "<kind>.<subject>.<expiresAtSeconds>.<signature>"
//   kind "u": a signed-in user (subject = user id)
//   kind "g": a gate device unlocked with the gate password (subject = "gate")
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const USER_COOKIE = "eps_session";
export const GATE_COOKIE = "eps_gate";
export const USER_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const GATE_TTL_SECONDS = 12 * 60 * 60;       // one shift

type Kind = "u" | "g";

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return s;
}

const sign = (payload: string, key: string) => createHmac("sha256", key).update(payload).digest("base64url");

export function safeEqual(a: string, b: string): boolean {
  // Hash first so different lengths don't leak through timing.
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function createToken(kind: Kind, subject: string, ttl: number, nowSec = Math.floor(Date.now() / 1000), key = secret()) {
  if (subject.includes(".")) throw new Error("Bad subject");
  const payload = `${kind}.${subject}.${nowSec + ttl}`;
  return `${payload}.${sign(payload, key)}`;
}

/** Returns the subject if the token is genuine, of the right kind and not expired. */
export function verifyToken(
  token: string | undefined,
  kind: Kind,
  nowSec = Math.floor(Date.now() / 1000),
  key = secret(),
): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [k, subject, exp, sig] = parts;
  if (k !== kind || !subject) return null;
  if (!/^\d+$/.test(exp) || Number(exp) < nowSec) return null;
  if (!safeEqual(sig, sign(`${k}.${subject}.${exp}`, key))) return null;
  return subject;
}

// The signed-in user's id, email, name and role travel inside the signed token, so pages
// know who you are without a database query. Base64url keeps the token free of dots.
// verified: an organiser who has redeemed a code from EPS (only they can create events).
export type SessionUser = { id: string; email: string; name: string | null; isOrganiser: boolean; verified: boolean };

export function encodeUser(u: SessionUser): string {
  return Buffer.from(JSON.stringify([u.id, u.email, u.name ?? "", u.isOrganiser ? 1 : 0, u.verified ? 1 : 0])).toString("base64url");
}

export function decodeUser(subject: string): SessionUser | null {
  try {
    const [id, email, name, org, verified] = JSON.parse(Buffer.from(subject, "base64url").toString("utf8"));
    if (typeof id !== "string" || typeof email !== "string") return null;
    return { id, email, name: name || null, isOrganiser: org === 1, verified: org === 1 && verified === 1 };
  } catch {
    return null;
  }
}

/** The gate password (12+ characters) from the environment. */
export function isGatePassword(given: string, env: Record<string, string | undefined> = process.env): boolean {
  const expected = env.GATE_PASSWORD;
  return !!expected && expected.length >= 12 && safeEqual(given, expected);
}

/** Only allow redirects to our own pages (blocks "//evil.com" and "https://..."). */
export function safeNextPath(next: string | null | undefined, fallback: string): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next;
}

/** Sign-in codes are stored as a keyed hash, never in plain text. */
export function hashLoginCode(email: string, code: string, key = secret()): string {
  return createHmac("sha256", key).update(`login:${email.toLowerCase()}:${code}`).digest("hex");
}

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const, // lax so links from emails keep you signed in; state changes use POST + JSON
  path: "/",
  maxAge,
});
