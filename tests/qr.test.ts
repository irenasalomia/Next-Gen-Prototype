// Run: npx tsx tests/qr.test.ts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { makeTicketCode, verifyTicketCode } from "../src/lib/qr.ts";

const secret = "test-secret-that-is-long-enough-1234567890";
const id = randomUUID();
const code = makeTicketCode(id, secret);

assert.equal(verifyTicketCode(code, secret), id, "genuine code accepted");
assert.equal(verifyTicketCode(code, secret + "x"), null, "wrong secret rejected");

const otherId = randomUUID();
const [v, , sig] = code.split(".");
assert.equal(verifyTicketCode(`${v}.${otherId}.${sig}`, secret), null, "swapped ticket ID rejected");
assert.equal(verifyTicketCode(code.slice(0, -1) + (code.endsWith("A") ? "B" : "A"), secret), null, "edited signature rejected");
assert.equal(verifyTicketCode("garbage", secret), null, "garbage rejected");
assert.throws(() => makeTicketCode(id, "short"), "short secret refused");

console.log("QR tests: 6 passed");
