// Run: npx tsx tests/validation.test.ts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { buyRequestSchema } from "../src/lib/validation.ts";

const base = () => ({
  eventId: randomUUID(),
  email: "  Ana@Example.RO ",
  idempotencyKey: randomUUID(),
  items: [{ ticketTypeId: randomUUID(), quantity: 2, holderNames: ["Ana Popescu", "Ștefan Țurcanu"] }],
});

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  PASS  ${name}`); };

ok("valid order accepted, email normalised, Romanian names allowed", () => {
  const r = buyRequestSchema.parse(base());
  assert.equal(r.email, "ana@example.ro");
});
ok("names must match quantity", () => {
  const b = base(); b.items[0].holderNames = ["Ana Popescu"];
  assert.equal(buyRequestSchema.safeParse(b).success, false);
});
ok("quantity above 10 rejected", () => {
  const b = base(); b.items[0].quantity = 11;
  assert.equal(buyRequestSchema.safeParse(b).success, false);
});
ok("script injection in name rejected", () => {
  const b = base(); b.items[0].holderNames = ["<script>x</script>", "Ana"];
  assert.equal(buyRequestSchema.safeParse(b).success, false);
});
ok("non-UUID IDs rejected (no SQL tricks)", () => {
  const b = base(); b.eventId = "1; DROP TABLE orders" as any;
  assert.equal(buyRequestSchema.safeParse(b).success, false);
});
ok("same ticket type twice rejected", () => {
  const b = base(); b.items.push({ ...b.items[0] });
  assert.equal(buyRequestSchema.safeParse(b).success, false);
});
ok("bad email rejected", () => {
  const b = base(); b.email = "not-an-email";
  assert.equal(buyRequestSchema.safeParse(b).success, false);
});

console.log(`Validation tests: ${n} passed`);
