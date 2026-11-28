// Who is signed in, and guards for pages and API routes.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { pool } from "./db";
import { GATE_COOKIE, USER_COOKIE, verifyToken } from "./session";

export type User = { id: string; email: string; name: string | null; isOrganiser: boolean };

export async function currentUser(): Promise<User | null> {
  const store = await cookies();
  const id = verifyToken(store.get(USER_COOKIE)?.value, "u");
  if (!id) return null;
  const { rows } = await pool.query("SELECT id, email, name, is_organiser FROM users WHERE id = $1", [id]);
  const r = rows[0];
  return r ? { id: r.id, email: r.email, name: r.name, isOrganiser: r.is_organiser } : null;
}

export async function hasGateSession(): Promise<boolean> {
  const store = await cookies();
  return verifyToken(store.get(GATE_COOKIE)?.value, "g") === "gate";
}

/** Pages: send visitors who aren't signed in to the login page. */
export async function requireUser(returnTo: string): Promise<User> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  return user;
}

export async function requireOrganiser(returnTo: string): Promise<User> {
  const user = await currentUser();
  if (!user || !user.isOrganiser) redirect(`/login?role=organiser&next=${encodeURIComponent(returnTo)}`);
  return user;
}

/** APIs: true if this user organises this event. */
export async function ownsEvent(user: User | null, eventId: string): Promise<boolean> {
  if (!user?.isOrganiser) return false;
  const { rowCount } = await pool.query("SELECT 1 FROM events WHERE id = $1 AND organiser_id = $2", [eventId, user.id]);
  return rowCount === 1;
}
