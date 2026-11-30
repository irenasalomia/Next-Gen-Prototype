// Every request body is checked against a schema before anything else runs.
import { z } from "zod";
import { CURRENCIES } from "./money";

const uuid = z.string().uuid();
const email = z.string().trim().toLowerCase().email().max(254);

export const personName = z
  .string()
  .trim()
  .min(2, "Each ticket needs the attendee's full name")
  .max(80)
  // Letters (any language, incl. ă â î ș ț), spaces, hyphens, apostrophes, dots.
  .regex(/^[\p{L}][\p{L} .'-]*$/u, "Names can only contain letters, spaces, hyphens and apostrophes");

// Step 1: pick tickets → start the hold.
export const holdRequestSchema = z.object({
  eventId: uuid,
  idempotencyKey: uuid,
  turnstileToken: z.string().max(4096).optional(),
  items: z
    .array(z.object({ ticketTypeId: uuid, quantity: z.number().int().min(1).max(10) }))
    .min(1)
    .max(10)
    .refine((items) => new Set(items.map((i) => i.ticketTypeId)).size === items.length, "Each ticket type may appear once"),
});

// Step 2: who's going, and where each ticket goes.
export const detailsSchema = z
  .object({
    email,
    split: z.boolean(),
    items: z
      .array(
        z.object({
          ticketTypeId: uuid,
          holderNames: z.array(personName).min(1).max(10),
          holderEmails: z.array(email).max(10).optional(),
        }),
      )
      .min(1)
      .max(10),
  })
  .superRefine((d, ctx) => {
    d.items.forEach((item, i) => {
      if (d.split && item.holderEmails?.length !== item.holderNames.length)
        ctx.addIssue({ code: "custom", path: ["items", i, "holderEmails"], message: "Add an email for every ticket" });
    });
  });

export const transferSchema = z.object({ toName: personName, toEmail: email });
export const listingSchema = z.object({ priceCents: z.number().int().min(1).max(100_000_000) });
export const resaleBuySchema = z.object({
  email,
  holderName: personName,
  idempotencyKey: uuid,
  turnstileToken: z.string().max(4096).optional(),
});

export const loginRequestSchema = z.object({ email, role: z.enum(["fan", "organiser"]) });
export const loginVerifySchema = z.object({
  email,
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
  role: z.enum(["fan", "organiser"]),
  name: z.string().trim().max(80).optional(),
  organiserCode: z.string().trim().max(40).optional(),
});

// Organisers
export const newEventSchema = z.object({
  name: z.string().trim().min(3).max(120),
  venue: z.string().trim().min(2).max(160),
  city: z.string().trim().max(80).default(""),
  description: z.string().trim().max(4000).default(""),
  category: z.enum(["festival", "concert", "comedy", "family", "other"]),
  // From <input type="datetime-local">: "2027-07-07T16:00", read as Bucharest time.
  startsAtLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a date and time"),
  currency: z.enum(CURRENCIES),
  publish: z.boolean(),
  allowTransfers: z.boolean(),
  allowResale: z.boolean(),
  dynamicPricing: z.boolean(),
  maxPerOrder: z.number().int().min(1).max(10),
  ticketTypes: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(80),
        priceCents: z.number().int().min(0).max(100_000_000),
        capacity: z.number().int().min(1).max(1_000_000),
      }),
    )
    .min(1, "Add at least one ticket type")
    .max(10),
});

export const eventSettingsSchema = z.object({
  status: z.enum(["draft", "announced", "on_sale", "closed"]).optional(),
  allowTransfers: z.boolean().optional(),
  allowResale: z.boolean().optional(),
  dynamicPricing: z.boolean().optional(),
  onsaleAt: z.string().datetime({ offset: true }).nullable().optional(), // when an announced event opens by itself
});

export const chartSchema = z.object({
  eventId: uuid,
  measure: z.enum(["tickets", "revenue", "orders"]),
  dimension: z.enum(["type", "day", "weekday", "hour", "channel"]),
  kind: z.enum(["bars", "line"]),
});
