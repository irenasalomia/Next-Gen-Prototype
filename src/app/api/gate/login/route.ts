// POST /api/gate/login — unlocks a gate device for one shift (plain form post).
import { NextResponse } from "next/server";
import { createToken, cookieOptions, isGatePassword, GATE_COOKIE, GATE_TTL_SECONDS } from "@/lib/session";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const back = (error: string) => NextResponse.redirect(new URL(`/gate/login?error=${error}`, req.url), 303);
  if (!rateLimit(`gate-login:${clientIp(req.headers)}`, 5, 60_000)) return back("slow");
  const form = await req.formData().catch(() => null);
  if (!isGatePassword(String(form?.get("password") ?? ""))) return back("wrong");

  const res = NextResponse.redirect(new URL("/gate", req.url), 303);
  res.cookies.set(GATE_COOKIE, createToken("g", "gate", GATE_TTL_SECONDS), { ...cookieOptions(GATE_TTL_SECONDS), sameSite: "strict" });
  return res;
}
