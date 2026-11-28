// Turns one sentence into a draft event, e.g.
// "Rooftop techno night at Linea, Bucharest, Saturday 5 June 2027 from 22:00.
//  300 general tickets at 90 lei, 40 VIP at 200 lei."
// This prototype uses simple pattern rules so it works offline and for free.
// In production an AI model would read the sentence; the output shape stays the same.
import type { Currency } from "./money";

export type Draft = {
  name: string;
  venue: string;
  city: string;
  category: "festival" | "concert" | "comedy" | "family" | "other";
  startsAtLocal: string; // "2027-06-05T22:00" or ""
  currency: Currency;
  description: string;
  ticketTypes: { name: string; price: string; qty: string }[];
};

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_RE = MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join("|");

const CURRENCY_WORDS: [RegExp, Currency][] = [
  [/\b(lei|ron)\b/i, "RON"],
  [/(€|\beur(o|os)?\b)/i, "EUR"],
  [/(£|\bgbp\b|\bpounds?\b)/i, "GBP"],
  [/(\$|\busd\b|\bdollars?\b)/i, "USD"],
];

const pad = (n: number) => String(n).padStart(2, "0");
const titleCase = (s: string) =>
  s.trim().replace(/\s+/g, " ").replace(/\b([a-zà-ž])/g, (c) => c.toUpperCase());

export function draftFromSentence(input: string, now = new Date()): Draft {
  const text = input.replace(/\s+/g, " ").trim().slice(0, 1000);
  const lower = text.toLowerCase();

  // Currency: first currency word found, else EUR.
  const currency = CURRENCY_WORDS.find(([re]) => re.test(text))?.[1] ?? "EUR";

  // Category from keywords.
  const category: Draft["category"] =
    /festival|fest\b/.test(lower) ? "festival"
    : /stand-?up|comedy|comedian/.test(lower) ? "comedy"
    : /family|kids|children/.test(lower) ? "family"
    : /concert|gig|live|techno|dj|band|orchestra|jazz|rock|night/.test(lower) ? "concert"
    : "other";

  // Date: "5 June 2027" or "June 5, 2027"; time: "22:00" or "10pm".
  let startsAtLocal = "";
  const d1 = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_RE})\\.?\\s*(\\d{4})?`, "i").exec(text);
  const d2 = new RegExp(`\\b(${MONTH_RE})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s*(\\d{4})?`, "i").exec(text);
  let day = 0, month = -1, year = 0;
  if (d1) { day = +d1[1]; month = MONTHS.findIndex((m) => m.startsWith(d1[2].toLowerCase().slice(0, 3))); year = d1[3] ? +d1[3] : 0; }
  else if (d2) { day = +d2[2]; month = MONTHS.findIndex((m) => m.startsWith(d2[1].toLowerCase().slice(0, 3))); year = d2[3] ? +d2[3] : 0; }
  if (month >= 0 && day >= 1 && day <= 31) {
    if (!year) {
      year = now.getFullYear();
      if (new Date(year, month, day) < now) year += 1; // next occurrence
    }
    let hh = 19, mm = 0;
    const t24 = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/.exec(text);
    const t12 = /\b(1[0-2]|0?[1-9])\s*(am|pm)\b/i.exec(text);
    if (t24) { hh = +t24[1]; mm = +t24[2]; }
    else if (t12) { hh = (+t12[1] % 12) + (t12[2].toLowerCase() === "pm" ? 12 : 0); }
    startsAtLocal = `${year}-${pad(month + 1)}-${pad(day)}T${pad(hh)}:${pad(mm)}`;
  }

  // Ticket types: "300 general tickets at 90 lei", "40 VIP at 200", "100 x Early bird @ €25".
  const ticketTypes: Draft["ticketTypes"] = [];
  const tre = /(\d[\d,.]*)\s*(?:x\s*)?([a-z][a-z \-]{0,30}?)\s*(?:tickets?|passes?|seats?)?\s*(?:at|@|for)\s*(?:€|£|\$)?\s*(\d+(?:[.,]\d{1,2})?)/gi;
  let m: RegExpExecArray | null;
  while ((m = tre.exec(text)) && ticketTypes.length < 10) {
    const qty = m[1].replace(/[,.]/g, "");
    const name = titleCase(m[2].replace(/\b(tickets?|passes?|seats?)\b/gi, "")) || "General";
    ticketTypes.push({ name, price: m[3].replace(",", "."), qty });
  }
  if (/\bfree\b/i.test(text) && ticketTypes.length === 0) ticketTypes.push({ name: "Free entry", price: "0", qty: "" });
  if (ticketTypes.length === 0) ticketTypes.push({ name: "General", price: "", qty: "" });

  // Name, venue, city: "<name> at <venue>, <city>, ..."
  const firstSentence = text.split(/(?<=\.)\s/)[0].replace(/\.$/, "");
  const parts = firstSentence.split(",").map((p) => p.trim()).filter(Boolean);
  let name = parts[0] ?? "";
  let venue = "";
  const at = /^(.*?)\s+(?:at|@|in)\s+(.+)$/i.exec(name);
  if (at) { name = at[1]; venue = at[2]; }
  const looksLikeDate = (p: string) => new RegExp(`\\d|${MONTH_RE}|monday|tuesday|wednesday|thursday|friday|saturday|sunday`, "i").test(p);
  const city = parts.slice(1).find((p) => !looksLikeDate(p)) ?? "";

  return {
    name: titleCase(name).slice(0, 120),
    venue: titleCase(venue).slice(0, 160),
    city: titleCase(city).slice(0, 80),
    category,
    startsAtLocal,
    currency,
    description: text.slice(0, 2000),
    ticketTypes,
  };
}
