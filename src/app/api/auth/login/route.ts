// POST /api/auth/login — plain HTML form post (works without JavaScript).
import { NextResponse } from "next/server";
import {
  createSessionToken, roleForPassword, safeNextPath, SESSION_COOKIE, SESSION_TTL_SECONDS,
} from "@/lib/session";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const form = await req.formData();
  const nextRaw = String(form.get("next") ?? "");
  const back = (error: string) =>
    NextResponse.redirect(
      new URL(`/login?error=${error}&next=${encodeURIComponent(safeNextPath(nextRaw, "/admin"))}`, req.url),
      303,
    );

  // 5 attempts per minute per IP: makes password guessing impractical.
  if (!rateLimit(`login:${clientIp(req.headers)}`, 5, 60_000)) return back("slow");

  const role = roleForPassword(String(form.get("password") ?? ""));
  if (!role) return back("wrong");

  const fallback = role === "admin" ? "/admin" : "/gate";
  let dest = safeNextPath(nextRaw, fallback);
  if (role === "gate" && dest.startsWith("/admin")) dest = "/gate"; // gate staff can't open admin

  const res = NextResponse.redirect(new URL(dest, req.url), 303);
  res.cookies.set(SESSION_COOKIE, createSessionToken(role), {
    httpOnly: true, // not readable by page scripts
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict", // not sent from other sites (blocks CSRF)
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}
