import { z } from "zod";

export const newEventSchema = z.object({
  name: z.string().trim().min(3).max(120),
  venue: z.string().trim().min(2).max(160),
  // From <input type="datetime-local">: "2027-07-07T16:00", read as Bucharest time.
  startsAtLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a date and time"),
  status: z.enum(["draft", "on_sale"]),
  currency: z.enum(["EUR", "RON"]),
  ticketTypes: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(80),
        priceCents: z.number().int().min(0).max(10_000_000),
        capacity: z.number().int().min(1).max(1_000_000),
        maxPerOrder: z.number().int().min(1).max(10),
      }),
    )
    .min(1, "Add at least one ticket type")
    .max(10),
});

export const statusSchema = z.object({ status: z.enum(["draft", "on_sale", "closed"]) });
