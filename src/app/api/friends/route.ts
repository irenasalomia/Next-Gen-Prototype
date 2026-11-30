// /api/friends — POST { email } add a friend (or invite them), PATCH { userId, action } accept/remove,
// DELETE { email } cancel an invite to someone without an account.
import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser } from "@/lib/auth";
import { addFriend, cancelInvite, respondToFriend } from "@/lib/fan";
import { appUrl, sendEmail } from "@/lib/mail";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const MESSAGES: Record<string, string> = {
  requested: "Friend request sent.",
  accepted: "You're now friends.",
  invited: "They don't have an account yet, so we've emailed them an invite.",
  already: "You're already friends.",
  self: "That's your own email.",
  organiser: "That's an organiser account, so it can't be added as a friend.",
  limit: "You've sent a lot of requests today. Try again tomorrow.",
};

async function fan() {
  const user = await currentUser();
  return user && !user.isOrganiser ? user : null;
}

export async function POST(req: Request) {
  try {
    const user = await fan();
    if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    if (!rateLimit(`friend:${user.id}`, 30, 60 * 60_000)) return NextResponse.json({ error: MESSAGES.limit }, { status: 429 });
    const parsed = z.object({ email: z.string().trim().toLowerCase().email().max(254) }).safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Please enter a valid email." }, { status: 400 });
    const result = await addFriend(user.id, parsed.data.email);
    const who = user.name ?? user.email;
    if (result === "requested") {
      await sendEmail(parsed.data.email, `${who} added you as a friend on EPS`, [
        `${who} wants to be friends on EPS, so you can see which events each other is going to.`,
      ], { url: `${appUrl(req)}/account?tab=friends`, label: "See the request" });
    } else if (result === "invited") {
      await sendEmail(parsed.data.email, `${who} invited you to EPS`, [
        `${who} wants to be friends on EPS, the ticket app for Beach, Please! and NIBIRU. Sign up with this email and you'll be connected.`,
      ], { url: `${appUrl(req)}/login`, label: "Join EPS" });
    }
    const ok = ["requested", "accepted", "invited", "already"].includes(result);
    return NextResponse.json({ ok, result, message: MESSAGES[result] }, { status: ok ? 200 : 400 });
  } catch (err) {
    console.error("add friend failed", err);
    return NextResponse.json({ error: "Couldn't send that. Please try again." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const user = await fan();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const parsed = z.object({ userId: z.string().uuid(), action: z.enum(["accept", "remove"]) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const ok = await respondToFriend(user.id, parsed.data.userId, parsed.data.action);
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}

export async function DELETE(req: Request) {
  const user = await fan();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const parsed = z.object({ email: z.string().email() }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  await cancelInvite(user.id, parsed.data.email);
  return NextResponse.json({ ok: true });
}
