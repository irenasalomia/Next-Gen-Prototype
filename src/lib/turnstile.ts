// Cloudflare Turnstile: an invisible "are you human?" check on the buy step.
// Without a secret the check is skipped in development. In production it is required,
// unless ALLOW_NO_BOT_CHECK=true is set on purpose (e.g. a quick first deploy).
export async function verifyTurnstile(token: string | undefined, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return process.env.NODE_ENV !== "production" || process.env.ALLOW_NO_BOT_CHECK === "true";
  if (!token) return false;

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret, response: token, remoteip: ip }),
  });
  const data = (await res.json()) as { success?: boolean };
  return data.success === true;
}
