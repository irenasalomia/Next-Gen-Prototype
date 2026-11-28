import { NextResponse } from "next/server";
import { GATE_COOKIE, USER_COOKIE } from "@/lib/session";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const res = NextResponse.redirect(new URL("/", req.url), 303);
  for (const name of [USER_COOKIE, GATE_COOKIE]) {
    res.cookies.set(name, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  }
  return res;
}
