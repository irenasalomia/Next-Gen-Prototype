// POST /api/auth/verify — checks the code, creates the account if needed, signs in.
import { NextResponse } from "next/server";
import { pool, transaction } from "@/lib/db";
import { loginVerifySchema } from "@/lib/validation";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { createToken, cookieOptions, hashLoginCode, safeEqual, USER_COOKIE, USER_TTL_SECONDS } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!rateLimit(`verify:${clientIp(req.headers)}`, 20, 10 * 60_000)) {
    return NextResponse.json({ error: "Too many attempts. Wait a few minutes." }, { status: 429 });
  }
  const parsed = loginVerifySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the code." }, { status: 400 });
  const { email, code, role, name } = parsed.data;

  // One code, five tries, ten minutes. Attempts are counted in the same statement that reads the code.
  const { rows } = await pool.query(
    `UPDATE login_codes SET attempts = attempts + 1
      WHERE email = $1 AND expires_at > now() AND attempts < 5
      RETURNING code_hash`,
    [email],
  );
  if (!rows[0] || !safeEqual(rows[0].code_hash, hashLoginCode(email, code))) {
    return NextResponse.json({ error: "That code isn't right, or it has expired. Request a new one." }, { status: 401 });
  }

  const userId = await transaction(async (client) => {
    await client.query("DELETE FROM login_codes WHERE email = $1", [email]); // single use
    const { rows: u } = await client.query(
      `INSERT INTO users (email, name, is_organiser) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET
         is_organiser = users.is_organiser OR EXCLUDED.is_organiser,
         name = COALESCE(users.name, EXCLUDED.name)
       RETURNING id`,
      [email, name || null, role === "organiser"], // any organiser can sign up: the platform is open
    );
    return u[0].id as string;
  });

  const res = NextResponse.json({ ok: true });
  res.cookies.set(USER_COOKIE, createToken("u", userId, USER_TTL_SECONDS), cookieOptions(USER_TTL_SECONDS));
  return res;
}
