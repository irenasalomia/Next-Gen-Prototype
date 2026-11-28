// Next.js helpers on top of session.ts: who is logged in, and guards for pages and APIs.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, verifySessionToken, type Role } from "./session";

export async function currentRole(): Promise<Role | null> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

/** For pages: send anyone without the right role to the login page. */
export async function requirePageRole(allowed: Role[], returnTo: string): Promise<Role> {
  const role = await currentRole();
  if (!role || !allowed.includes(role)) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  return role;
}

/** For API routes: returns the role, or null (caller answers 401). */
export async function apiRole(allowed: Role[]): Promise<Role | null> {
  const role = await currentRole();
  return role && allowed.includes(role) ? role : null;
}
