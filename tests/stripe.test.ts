// Run: npx tsx tests/stripe.test.ts
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyWebhook, buildCheckoutParams } from "../src/lib/stripe.ts";

const secret = "whsec_test_secret";
const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed", data: { object: { metadata: { order_id: "abc" } } } });
const now = 1_800_000_000;
const sign = (t: number, payload: string, s = secret) =>
  createHmac("sha256", s).update(`${t}.${payload}`).digest("hex");
const header = (t: number, payload = body, s = secret) => `t=${t},v1=${sign(t, payload, s)}`;

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  PASS  ${name}`); };

ok("genuine webhook accepted", () => {
  assert.equal(verifyWebhook(body, header(now), secret, 300, now).id, "evt_1");
});
ok("edited body rejected", () => {
  assert.throws(() => verifyWebhook(body.replace("abc", "xyz"), header(now), secret, 300, now), /Invalid/);
});
ok("wrong secret rejected", () => {
  assert.throws(() => verifyWebhook(body, header(now, body, "whsec_other"), secret, 300, now), /Invalid/);
});
ok("replayed old webhook rejected", () => {
  assert.throws(() => verifyWebhook(body, header(now - 301), secret, 300, now), /tolerance/);
});
ok("missing header rejected", () => {
  assert.throws(() => verifyWebhook(body, null, secret, 300, now), /Missing/);
});
ok("one valid signature among several accepted (secret rotation)", () => {
  const h = `t=${now},v1=${"0".repeat(64)},v1=${sign(now, body)}`;
  assert.equal(verifyWebhook(body, h, secret, 300, now).id, "evt_1");
});

ok("checkout params encoded the way Stripe expects", () => {
  const p = buildCheckoutParams({
    orderId: "order-1", email: "a@b.ro", baseUrl: "https://x.test", nowSeconds: now,
    items: [{ name: "VIP", unitAmountCents: 35000, currency: "EUR", quantity: 2 }],
  });
  assert.equal(p.get("mode"), "payment");
  assert.equal(p.get("metadata[order_id]"), "order-1");
  assert.equal(p.get("payment_intent_data[metadata][order_id]"), "order-1");
  assert.equal(p.get("line_items[0][quantity]"), "2");
  assert.equal(p.get("line_items[0][price_data][currency]"), "eur");
  assert.equal(p.get("line_items[0][price_data][unit_amount]"), "35000");
  assert.equal(p.get("line_items[0][price_data][product_data][name]"), "VIP");
  assert.equal(p.get("expires_at"), String(now + 31 * 60)); // Stripe minimum is 30 min
  assert.equal(p.get("success_url"), "https://x.test/orders/order-1?paid=1");
});

console.log(`Stripe tests: ${n} passed`);
