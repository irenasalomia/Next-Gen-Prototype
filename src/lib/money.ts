export const CURRENCIES = ["EUR", "RON", "GBP", "USD"] as const;
export type Currency = (typeof CURRENCIES)[number];

export function isCurrency(c: unknown): c is Currency {
  return typeof c === "string" && (CURRENCIES as readonly string[]).includes(c);
}

/** 18000, "EUR" → "€180". Whole amounts drop the decimals. */
export function money(cents: number, currency: string): string {
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(cents / 100);
}

// Display-only conversion for the organiser dashboard. Payments always happen in the
// event's own currency. Fixed sample rates (per 1 EUR); a live rates feed would replace these.
export const SAMPLE_RATES_PER_EUR: Record<Currency, number> = { EUR: 1, RON: 4.97, GBP: 0.85, USD: 1.08 };

export function convertCents(cents: number, from: Currency, to: Currency): number {
  if (from === to) return cents;
  return Math.round((cents / SAMPLE_RATES_PER_EUR[from]) * SAMPLE_RATES_PER_EUR[to]);
}

/** Same rule as current_price() in db/schema.sql, for showing upcoming price steps. */
export function dynamicPrice(base: number, reserved: number, capacity: number, dynamic: boolean): number {
  if (!dynamic || capacity === 0) return base;
  const r = reserved / capacity;
  if (r >= 0.8) return Math.round(base * 1.2);
  if (r >= 0.5) return Math.round(base * 1.1);
  return base;
}
