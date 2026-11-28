// POST /api/auth/request-code — emails a 6-digit sign-in code (valid 10 minutes).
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
  const parsed = loginRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  const { email } = parsed.data;

  // Limits per device and per inbox stop code-spamming someone else's email.
  if (!rateLimit(`code-ip:${clientIp(req.headers)}`, 10, 10 * 60_000) || !rateLimit(`code-mail:${email}`, 3, 10 * 60_000)) {
    return NextResponse.json({ error: "Too many codes requested. Wait a few minutes." }, { status: 429 });
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await pool.query(
    `INSERT INTO login_codes (email, code_hash, expires_at, attempts) VALUES ($1, $2, now() + interval '10 minutes', 0)
     ON CONFLICT (email) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0`,
    [email, hashLoginCode(email, code)],
  );

  if (emailEnabled()) {
    await sendEmail(email, `Your sign-in code: ${code}`, [`Your EPS sign-in code is ${code}.`, "It works for 10 minutes. If you didn't ask for it, ignore this email."]);
    return NextResponse.json({ ok: true });
  }
  // Demo mode: no email service, so the code is shown on screen (and logged).
  console.log(`[demo login] ${email} code=${code}`);
  return NextResponse.json({ ok: true, demoCode: code });
}
