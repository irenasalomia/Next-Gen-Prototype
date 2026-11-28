// Run: npx tsx tests/draft.test.ts
import assert from "node:assert/strict";
import { draftFromSentence } from "../src/lib/draft.ts";

const now = new Date("2026-11-28T12:00:00Z");
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log(`  PASS  ${name}`); };

ok("the design's example sentence", () => {
  const d = draftFromSentence("Rooftop techno night at Linea, Bucharest, Saturday 5 June 2027 from 22:00. 300 general tickets at 90 lei, 40 VIP at 200 lei.", now);
  assert.equal(d.name, "Rooftop Techno Night");
  assert.equal(d.venue, "Linea");
  assert.equal(d.city, "Bucharest");
  assert.equal(d.startsAtLocal, "2027-06-05T22:00");
  assert.equal(d.currency, "RON");
  assert.equal(d.category, "concert");
  assert.deepEqual(d.ticketTypes, [{ name: "General", price: "90", qty: "300" }, { name: "VIP", price: "200", qty: "40" }]);
});
ok("festival in euros, US-style date, no year", () => {
  const d = draftFromSentence("Summer Jazz Festival at Old Port, Constanța, July 12 at 6pm. 500 early bird passes at €45, 200 standard for €60", now);
  assert.equal(d.category, "festival");
  assert.equal(d.currency, "EUR");
  assert.equal(d.startsAtLocal, "2027-07-12T18:00");
  assert.equal(d.ticketTypes.length, 2);
  assert.deepEqual(d.ticketTypes[0], { name: "Early Bird", price: "45", qty: "500" });
});
ok("free family event", () => {
  const d = draftFromSentence("Kids craft morning at City Library, Iași, 3 May 2027 10:00, free", now);
  assert.equal(d.category, "family");
  assert.equal(d.ticketTypes[0].price, "0");
});
ok("gibberish still returns an editable draft", () => {
  const d = draftFromSentence("something fun", now);
  assert.equal(d.startsAtLocal, "");
  assert.equal(d.ticketTypes.length, 1);
});
console.log(`Draft tests: ${n} passed`);
