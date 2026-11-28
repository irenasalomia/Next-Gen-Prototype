// POST /api/org/draft — turn one sentence into a draft event (see src/lib/draft.ts).
import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, isVerifiedOrganiser } from "@/lib/auth";
import { draftFromSentence } from "@/lib/draft";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user?.isOrganiser) return NextResponse.json({ error: "Please sign in as an organiser." }, { status: 401 });
  if (!isVerifiedOrganiser(user)) return NextResponse.json({ error: "Enter your EPS organiser code first." }, { status: 403 });
  const parsed = z.object({ sentence: z.string().trim().min(5).max(1000) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Describe your event in a sentence or two." }, { status: 400 });
  return NextResponse.json(draftFromSentence(parsed.data.sentence));
}
