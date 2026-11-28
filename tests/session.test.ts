// Run: npx tsx tests/session.test.ts
import assert from "node:assert/strict";
import { createSessionToken, verifySessionToken, roleForPassword, safeNextPath, SESSION_TTL_SECONDS } from "../src/lib/session.ts";

const key = "k".repeat(40);
const now = 1_800_000_000;
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  PASS  ${name}`); };

ok("valid admin session accepted", () => {
  assert.equal(verifySessionToken(createSessionToken("admin", now, key), now + 60, key), "admin");
});
ok("expired session rejected", () => {
  assert.equal(verifySessionToken(createSessionToken("gate", now, key), now + SESSION_TTL_SECONDS + 1, key), null);
});
ok("gate staff can't promote themselves to admin", () => {
  const [, exp, sig] = createSessionToken("gate", now, key).split(".");
  assert.equal(verifySessionToken(`admin.${exp}.${sig}`, now, key), null);
});
ok("extended expiry rejected", () => {
  const [role, , sig] = createSessionToken("admin", now, key).split(".");
  assert.equal(verifySessionToken(`${role}.${now + 999_999}.${sig}`, now, key), null);
});
ok("token from another secret rejected", () => {
  assert.equal(verifySessionToken(createSessionToken("admin", now, "x".repeat(40)), now, key), null);
});
ok("passwords map to the right role", () => {
  const env = { ADMIN_PASSWORD: "admin-pass-123456", GATE_PASSWORD: "gate-pass-123456" };
  assert.equal(roleForPassword("admin-pass-123456", env), "admin");
  assert.equal(roleForPassword("gate-pass-123456", env), "gate");
  assert.equal(roleForPassword("guess", env), null);
  assert.equal(roleForPassword("", { ADMIN_PASSWORD: "" }), null);
  assert.equal(roleForPassword("short", { ADMIN_PASSWORD: "short" }), null, "passwords under 12 chars never work");
});
ok("redirects only to our own pages", () => {
  assert.equal(safeNextPath("/gate", "/admin"), "/gate");
  assert.equal(safeNextPath("//evil.com", "/admin"), "/admin");
  assert.equal(safeNextPath("https://evil.com", "/admin"), "/admin");
  assert.equal(safeNextPath("/\\evil.com", "/admin"), "/admin");
});

console.log(`Session tests: ${n} passed`);
