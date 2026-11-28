// Run: npx tsx tests/session.test.ts
import assert from "node:assert/strict";
import { createToken, verifyToken, isGatePassword, safeNextPath, hashLoginCode, encodeUser, decodeUser, USER_TTL_SECONDS } from "../src/lib/session.ts";

const key = "k".repeat(40);
const now = 1_800_000_000;
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  PASS  ${name}`); };
const uid = "6f1c2c7e-2d7a-4e8f-9d63-0b1f3a5c9e11";

ok("valid user session accepted", () => {
  assert.equal(verifyToken(createToken("u", uid, USER_TTL_SECONDS, now, key), "u", now + 60, key), uid);
});
ok("expired session rejected", () => {
  assert.equal(verifyToken(createToken("u", uid, USER_TTL_SECONDS, now, key), "u", now + USER_TTL_SECONDS + 1, key), null);
});
ok("gate token can't be used as a user session", () => {
  assert.equal(verifyToken(createToken("g", "gate", 3600, now, key), "u", now, key), null);
});
ok("swapping in another user id breaks the signature", () => {
  const [k, , exp, sig] = createToken("u", uid, USER_TTL_SECONDS, now, key).split(".");
  assert.equal(verifyToken(`${k}.00000000-0000-4000-8000-000000000001.${exp}.${sig}`, "u", now, key), null);
});
ok("extended expiry rejected", () => {
  const [k, s, , sig] = createToken("u", uid, 60, now, key).split(".");
  assert.equal(verifyToken(`${k}.${s}.${now + 999_999}.${sig}`, "u", now, key), null);
});
ok("token from another secret rejected", () => {
  assert.equal(verifyToken(createToken("u", uid, 60, now, "x".repeat(40)), "u", now, key), null);
});
ok("gate password: right, wrong, too short", () => {
  assert.equal(isGatePassword("gate-pass-123456", { GATE_PASSWORD: "gate-pass-123456" }), true);
  assert.equal(isGatePassword("guess", { GATE_PASSWORD: "gate-pass-123456" }), false);
  assert.equal(isGatePassword("short", { GATE_PASSWORD: "short" }), false);
});
ok("login codes are hashed per email", () => {
  assert.notEqual(hashLoginCode("a@x.ro", "123456", key), hashLoginCode("b@x.ro", "123456", key));
  assert.equal(hashLoginCode("A@x.ro", "123456", key), hashLoginCode("a@x.ro", "123456", key));
});
ok("redirects only to our own pages", () => {
  assert.equal(safeNextPath("/tickets", "/"), "/tickets");
  assert.equal(safeNextPath("//evil.com", "/"), "/");
  assert.equal(safeNextPath("https://evil.com", "/"), "/");
  assert.equal(safeNextPath("/\\evil.com", "/"), "/");
});

ok("session carries the user's role; editing it breaks the signature", () => {
  const fan = { id: uid, email: "ana.pop@example.com", name: "Ana", isOrganiser: false, verified: false };
  const token = createToken("u", encodeUser(fan), USER_TTL_SECONDS, now, key);
  assert.deepEqual(decodeUser(verifyToken(token, "u", now, key)!), fan);
  const [k, , exp, sig] = token.split(".");
  const promoted = encodeUser({ ...fan, isOrganiser: true, verified: true });
  assert.equal(verifyToken(`${k}.${promoted}.${exp}.${sig}`, "u", now, key), null);
});
ok("garbage session payload is ignored", () => assert.equal(decodeUser("not-base64-json"), null));

console.log(`Session tests: ${n} passed`);
