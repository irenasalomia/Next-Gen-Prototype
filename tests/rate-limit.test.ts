// Run: npx tsx tests/rate-limit.test.ts
import assert from "node:assert/strict";
import { rateLimit, clientIp } from "../src/lib/rate-limit.ts";

const t0 = 1_000_000;
for (let i = 0; i < 10; i++) assert.equal(rateLimit("ip-a", 10, 60_000, t0 + i), true);
assert.equal(rateLimit("ip-a", 10, 60_000, t0 + 11), false, "11th request in a minute blocked");
assert.equal(rateLimit("ip-b", 10, 60_000, t0 + 11), true, "other visitors unaffected");
assert.equal(rateLimit("ip-a", 10, 60_000, t0 + 60_001), true, "allowed again after the window");

assert.equal(clientIp(new Headers({ "cf-connecting-ip": "1.2.3.4", "x-forwarded-for": "9.9.9.9" })), "1.2.3.4");
assert.equal(clientIp(new Headers({ "x-forwarded-for": "5.6.7.8, 10.0.0.1" })), "5.6.7.8");

console.log("Rate-limit tests: 6 passed");
