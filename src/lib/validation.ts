// Every request body is checked against a schema before anything else runs.
import { z } from "zod";

const holderName = z
  .string()
  .trim()
  .min(2, "Each ticket needs the attendee's full name")
  .max(80)
  // Letters (any language, incl. ă â î ș ț), spaces, hyphens, apostrophes, dots.
  .regex(/^[\p{L}][\p{L} .'-]*$/u, "Names can only contain letters, spaces, hyphens and apostrophes");

export const buyRequestSchema = z
  .object({
    eventId: z.string().uuid(),
    email: z.string().trim().toLowerCase().email().max(254),
    idempotencyKey: z.string().uuid(),
    turnstileToken: z.string().max(4096).optional(),
    items: z
      .array(
        z.object({
          ticketTypeId: z.string().uuid(),
          quantity: z.number().int().min(1).max(10),
          holderNames: z.array(holderName).min(1).max(10),
        }),
      )
      .min(1)
      .max(4),
  })
  .superRefine((req, ctx) => {
    req.items.forEach((item, i) => {
      if (item.holderNames.length !== item.quantity)
        ctx.addIssue({ code: "custom", path: ["items", i, "holderNames"], message: "One name per ticket" });
    });
    const ids = req.items.map((i) => i.ticketTypeId);
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({ code: "custom", path: ["items"], message: "Each ticket type may appear once" });
  });

export type BuyRequest = z.infer<typeof buyRequestSchema>;
