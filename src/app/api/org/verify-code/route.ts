// POST /api/org/verify-code — a signed-in organiser redeems their EPS organiser code.
import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { currentUser } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { createToken, cookieOptions, encodeUser, USER_COOKIE, USER_TTL_SECONDS } from "@/lib/session";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const user = await currentUser();
    if (!user?.isOrganiser) return NextResponse.json({ error: "Please sign in with your organiser account." }, { status: 401 });
    // Codes can't be guessed by brute force: 10 tries an hour per account.
    if (!rateLimit(`org-code:${user.id}`, 10, 60 * 60_000)) {
      return NextResponse.json({ error: "Too many attempts. Try again in an hour or contact EPS." }, { status: 429 });
    }
    const parsed = z.object({ code: z.string().trim().min(4).max(40) }).safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Enter the code EPS sent you." }, { status: 400 });

    const { rows } = await pool.query("SELECT redeem_organiser_code($1, $2) AS ok", [user.id, parsed.data.code]);
    if (rows[0].ok !== true) {
      return NextResponse.json({ error: "That code isn't valid, has been used, or has expired. Contact EPS for a new one." }, { status: 400 });
    }
    // Re-issue the session so pages know the account is verified.
    const res = NextResponse.json({ ok: true });
    res.cookies.set(USER_COOKIE, createToken("u", encodeUser({ ...user, verified: true }), USER_TTL_SECONDS), cookieOptions(USER_TTL_SECONDS));
    return res;
  } catch (err) {
    console.error("verify-code failed", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
