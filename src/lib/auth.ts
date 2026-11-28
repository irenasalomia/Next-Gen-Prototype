// Who is signed in, and guards for pages and API routes.
// Fan and organiser accounts are separate: each email is one or the other.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { pool } from "./db";
import { GATE_COOKIE, USER_COOKIE, verifyToken, decodeUser, type SessionUser } from "./session";

export type User = SessionUser;

/** Reads the signed session cookie. No database query. */
export async function currentUser(): Promise<User | null> {
  const store = await cookies();
  const subject = verifyToken(store.get(USER_COOKIE)?.value, "u");
  return subject ? decodeUser(subject) : null;
}

export async function hasGateSession(): Promise<boolean> {
  const store = await cookies();
  return verifyToken(store.get(GATE_COOKIE)?.value, "g") === "gate";
}

/** Fan pages: organisers go to their dashboard; visitors go to the fan sign-in. */
export async function requireFan(returnTo: string): Promise<User> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  if (user.isOrganiser) redirect("/org/insights");
  return user;
}

/** Organiser pages: everyone else goes to the sign-in page. Unverified organisers get in,
 *  but the pages show the "enter your organiser code" step instead of their tools. */
export async function requireOrganiser(returnTo: string): Promise<User> {
  const user = await currentUser();
  if (!user || !user.isOrganiser) redirect(`/login?as=organiser&next=${encodeURIComponent(returnTo)}`);
  return user;
}

/** APIs that create or manage events: only organisers verified with an EPS code. */
export const isVerifiedOrganiser = (user: User | null): user is User => !!user?.isOrganiser && user.verified;

/** APIs: true if this user organises this event. */
export async function ownsEvent(user: User | null, eventId: string): Promise<boolean> {
  if (!isVerifiedOrganiser(user)) return false;
  const { rowCount } = await pool.query("SELECT 1 FROM events WHERE id = $1 AND organiser_id = $2", [eventId, user.id]);
  return rowCount === 1;
}
