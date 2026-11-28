// POST /api/auth/request-code — emails a 6-digit sign-in code (valid 10 minutes).
// Fan and organiser accounts are separate, so a fan email can't sign in as an organiser or vice versa.
import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { pool } from "@/lib/db";
import { loginRequestSchema } from "@/lib/validation";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { hashLoginCode } from "@/lib/session";
import { emailEnabled, sendEmail } from "@/lib/mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const parsed = loginRequestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    const { email, role } = parsed.data;

    // Limits per device and per inbox stop code-spamming someone else's email.
    if (!rateLimit(`code-ip:${clientIp(req.headers)}`, 10, 10 * 60_000) || !rateLimit(`code-mail:${email}`, 3, 10 * 60_000)) {
      return NextResponse.json({ error: "Too many codes requested. Wait a few minutes." }, { status: 429 });
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    // One round trip: check the account type and store the code together.
    const { rows } = await pool.query(
      `WITH existing AS (SELECT is_organiser FROM users WHERE email = $1),
            saved AS (
              INSERT INTO login_codes (email, code_hash, expires_at, attempts)
              SELECT $1, $2, now() + interval '10 minutes', 0
               WHERE NOT EXISTS (SELECT 1 FROM existing WHERE is_organiser <> $3)
              ON CONFLICT (email) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0
              RETURNING 1)
       SELECT (SELECT is_organiser FROM existing) AS is_organiser, EXISTS (SELECT 1 FROM saved) AS saved`,
      [email, hashLoginCode(email, code), role === "organiser"],
    );
    if (!rows[0].saved) {
      return NextResponse.json({
        error: role === "organiser"
          ? "This email belongs to a fan account. Organiser accounts need their own email address."
          : "This email belongs to an organiser account, so it can't be used to buy tickets. Use a different email.",
      }, { status: 409 });
    }

    if (emailEnabled()) {
      await sendEmail(email, `Your sign-in code: ${code}`, [`Your EPS sign-in code is ${code}.`, "It works for 10 minutes. If you didn't ask for it, ignore this email."]);
      return NextResponse.json({ ok: true });
    }
    // Demo mode: no email service, so the code is shown on screen (and logged).
    console.log(`[demo login] ${email} code=${code}`);
    return NextResponse.json({ ok: true, demoCode: code });
  } catch (err) {
    console.error("request-code failed", err);
    return NextResponse.json({ error: "We couldn't send a code just now. Please try again." }, { status: 500 });
  }
}
