// Run: npx tsx tests/validation.test.ts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { holdRequestSchema, detailsSchema, newEventSchema, listingSchema } from "../src/lib/validation.ts";

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  PASS  ${name}`); };
const type = randomUUID();

ok("hold: valid selection accepted", () => {
  assert.equal(holdRequestSchema.safeParse({ eventId: randomUUID(), idempotencyKey: randomUUID(), items: [{ ticketTypeId: type, quantity: 2 }] }).success, true);
});
ok("hold: more than 10 of one type rejected", () => {
  assert.equal(holdRequestSchema.safeParse({ eventId: randomUUID(), idempotencyKey: randomUUID(), items: [{ ticketTypeId: type, quantity: 11 }] }).success, false);
});
ok("hold: SQL in IDs rejected", () => {
  assert.equal(holdRequestSchema.safeParse({ eventId: "1; DROP TABLE orders", idempotencyKey: randomUUID(), items: [] }).success, false);
});
ok("details: email normalised, Romanian names allowed", () => {
  const r = detailsSchema.parse({ email: " Ana@Example.RO ", split: false, items: [{ ticketTypeId: type, holderNames: ["Ana Popescu", "Ștefan Țurcanu"] }] });
  assert.equal(r.email, "ana@example.ro");
});
ok("details: split delivery needs an email per ticket", () => {
  assert.equal(detailsSchema.safeParse({ email: "a@b.ro", split: true, items: [{ ticketTypeId: type, holderNames: ["Ana Pop", "Ion Pop"], holderEmails: ["a@b.ro"] }] }).success, false);
  assert.equal(detailsSchema.safeParse({ email: "a@b.ro", split: true, items: [{ ticketTypeId: type, holderNames: ["Ana Pop", "Ion Pop"], holderEmails: ["a@b.ro", "ion@b.ro"] }] }).success, true);
});
ok("details: script tags in names rejected", () => {
  assert.equal(detailsSchema.safeParse({ email: "a@b.ro", split: false, items: [{ ticketTypeId: type, holderNames: ["<script>x</script>"] }] }).success, false);
});
const ev = {
  name: "Rooftop Techno Night", venue: "Linea", city: "Bucharest", description: "", category: "concert",
  startsAtLocal: "2027-06-05T22:00", currency: "RON", publish: true, allowTransfers: true, allowResale: false,
  dynamicPricing: true, maxPerOrder: 6, ticketTypes: [{ name: "General", priceCents: 9000, capacity: 300 }],
};
ok("new event: valid event accepted", () => assert.equal(newEventSchema.safeParse(ev).success, true));
ok("new event: unknown currency rejected", () => assert.equal(newEventSchema.safeParse({ ...ev, currency: "BTC" }).success, false));
ok("new event: needs a ticket type", () => assert.equal(newEventSchema.safeParse({ ...ev, ticketTypes: [] }).success, false));
ok("resale: price must be positive", () => assert.equal(listingSchema.safeParse({ priceCents: 0 }).success, false));

console.log(`Validation tests: ${n} passed`);
