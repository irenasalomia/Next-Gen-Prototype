// Simple sliding-window rate limiter, kept in memory.
// Good enough for the prototype and for tests. In production each server instance
// has its own memory, so the real limit sits in Cloudflare rate-limiting rules
// (or a shared store such as Redis/Upstash).
const hits = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 50_000) hits.clear(); // crude memory guard
  return true;
}

export function clientIp(headers: Headers): string {
  // Cloudflare sets cf-connecting-ip; Vercel sets x-forwarded-for.
  return (
    headers.get("cf-connecting-ip") ??
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}
