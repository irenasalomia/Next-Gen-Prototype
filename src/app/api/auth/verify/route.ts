// POST /api/auth/verify — checks the code, creates the account if needed, signs in.
// New organisers can add their EPS organiser code here; they can also add it later.
import { NextResponse } from "next/server";
import { claimFriendInvites } from "@/lib/fan";
import { pool } from "@/lib/db";
import { loginVerifySchema } from "@/lib/validation";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { createToken, cookieOptions, encodeUser, hashLoginCode, safeEqual, USER_COOKIE, USER_TTL_SECONDS } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    if (!rateLimit(`verify:${clientIp(req.headers)}`, 20, 10 * 60_000)) {
      return NextResponse.json({ error: "Too many attempts. Wait a few minutes." }, { status: 429 });
    }
    const parsed = loginVerifySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the code." }, { status: 400 });
    const { email, code, role, name, organiserCode } = parsed.data;

    // 1) Count the attempt and read the code in one statement: one code, five tries, ten minutes.
    const { rows } = await pool.query(
      `UPDATE login_codes SET attempts = attempts + 1
        WHERE email = $1 AND expires_at > now() AND attempts < 5
        RETURNING code_hash`,
      [email],
    );
    if (!rows[0] || !safeEqual(rows[0].code_hash, hashLoginCode(email, code))) {
      return NextResponse.json({ error: "That code isn't right, or it has expired. Request a new one." }, { status: 401 });
    }

    // 2) Use up the code and create or load the account. The account type never switches.
    const { rows: u } = await pool.query(
      `WITH used AS (DELETE FROM login_codes WHERE email = $1)
       INSERT INTO users (email, name, is_organiser) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET name = COALESCE(users.name, EXCLUDED.name)
       RETURNING id, email, name, is_organiser, organiser_verified_at IS NOT NULL AS verified, onboarded_at IS NULL AS needs_onboarding`,
      [email, name || null, role === "organiser"],
    );
    const user = u[0];
    if (user.is_organiser !== (role === "organiser")) {
      return NextResponse.json({ error: "This email is registered for a different kind of account." }, { status: 409 });
    }

    // 3) Organisers: redeem their EPS code if they gave one. A wrong code doesn't block sign-in.
    let verified: boolean = user.verified;
    let codeProblem = false;
    if (user.is_organiser && !verified && organiserCode) {
      const { rows: r } = await pool.query("SELECT redeem_organiser_code($1, $2) AS ok", [user.id, organiserCode]);
      verified = r[0].ok === true;
      codeProblem = !verified;
    }

    const token = createToken("u", encodeUser({ id: user.id, email: user.email, name: user.name, isOrganiser: user.is_organiser, verified }), USER_TTL_SECONDS);
    // Friend invites sent to this email become requests now that they have an account.
    if (!user.is_organiser) await claimFriendInvites(user.id, user.email);
    // New fans pick their artists next.
    const res = NextResponse.json({ ok: true, verified, codeProblem, onboard: !user.is_organiser && user.needs_onboarding === true });
    res.cookies.set(USER_COOKIE, token, cookieOptions(USER_TTL_SECONDS));
    return res;
  } catch (err) {
    console.error("verify failed", err);
    return NextResponse.json({ error: "Sign-in failed. Please try again." }, { status: 500 });
  }
}
