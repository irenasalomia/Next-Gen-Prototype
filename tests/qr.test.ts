// Run: npx tsx tests/qr.test.ts
import assert from "node:assert/strict";
import { randomUUID, webcrypto } from "node:crypto";
import { codeAt, ticketKey, verifyTicketCode } from "../src/lib/qr.ts";
import { liveCode } from "../src/lib/live-code.ts";

if (!globalThis.crypto) (globalThis as { crypto?: unknown }).crypto = webcrypto;

const secret = "test-secret-that-is-long-enough-1234567890";
const id = randomUUID();
const now = Date.UTC(2027, 6, 7, 18, 0, 0);
let passed = 0;
const ok = (cond: boolean, msg: string) => { assert.ok(cond, msg); passed++; };

const code = codeAt(id, secret, now);
const v = verifyTicketCode(code, secret, now);
ok(v.ok && v.ticketId === id, "live code accepted");
ok(!verifyTicketCode(code, secret + "x", now).ok, "wrong secret rejected");

const parts = code.split(".");
ok(!verifyTicketCode([parts[0], randomUUID(), parts[2], parts[3]].join("."), secret, now).ok, "swapped ticket ID rejected");
ok(!verifyTicketCode(code.slice(0, -1) + (code.endsWith("A") ? "B" : "A"), secret, now).ok, "edited code rejected");
ok(!verifyTicketCode([parts[0], parts[1], String(Number(parts[2]) + 5), parts[3]].join("."), secret, now).ok, "edited time rejected");
ok(!verifyTicketCode("garbage", secret, now).ok, "garbage rejected");

// A screenshot: genuine code, shown a minute later.
const later = verifyTicketCode(code, secret, now + 60_000);
ok(!later.ok && later.reason === "expired", "screenshot from a minute ago refused as expired");
ok(verifyTicketCode(code, secret, now + 25_000).ok, "code still good 25 seconds later (slow scan)");
ok(codeAt(id, secret, now) !== codeAt(id, secret, now + 10_000), "code changes every 10 seconds");

// The phone's Web Crypto version makes exactly the code the gate expects.
const phone = await liveCode(id, ticketKey(id, secret), now);
ok(phone === code, "phone and gate agree");

assert.throws(() => codeAt(id, "short"), "short secret refused"); passed++;

console.log(`QR tests: ${passed} passed`);
