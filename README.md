# Ticketing prototype

A secure ticketing engine that **never oversells, even with thousands of buyers clicking at once**.

Step 1 of 4 is done: the core engine (database schema, stock logic and tests).
The full design is in the architecture doc (link shared separately).

## What's proven so far

The tests run against a real PostgreSQL 16 database:

| Test | Result |
| --- | --- |
| 1,000 buyers race for 100 tickets, 200 at a time | Exactly 100 orders, 900 clean "sold out" replies |
| Same request sent 5 times at once (double-click) | One order, stock taken once |
| Stripe webhook delivered twice | Tickets issued once |
| One QR code scanned 10 times at once | 1 valid, 9 "already used" |
| Unpaid holds pass 10 minutes | Stock returned automatically |
| Payment arrives after hold expired | Re-reserved if stock is left, otherwise flagged for refund |
| App code tries to push stock over capacity | Database refuses it (CHECK constraint) |
| Forged, edited or swapped QR codes | Rejected (HMAC-SHA256 signature) |

The race test takes ~16 s, mostly from starting 1,000 separate `psql` processes. The k6 load
tests in step 4 will measure real request latency.

## How it works

All stock changes happen inside four PostgreSQL functions (`db/schema.sql`). Each is one transaction:

- `reserve_tickets` checks and takes stock in **one guarded UPDATE**
  (`WHERE reserved + qty <= capacity`), then creates a 10-minute hold.
- `expire_holds` frees stock from unpaid holds. It's safe to run on several workers at once (`SKIP LOCKED`).
- `confirm_payment` runs only from the verified Stripe webhook. It is replay-proof and issues named tickets.
- `use_ticket` lets each ticket through the gate exactly once.

`src/lib/qr.ts` signs ticket codes so they can't be forged. `src/lib/inventory.ts` is the app's
wrapper around the database functions.

## Run the tests

Needs PostgreSQL 14+ and Node 20+.

```bash
createdb ticketing_test
DATABASE_URL=postgres://localhost/ticketing_test ./tests/db-tests.sh   # drops & recreates the schema
npx tsx tests/qr.test.ts
```

## Roadmap

- [x] 1. Core engine: schema, reserve / expire / confirm / scan, concurrency tests
- [ ] 2. Buyer flow: Next.js event page, checkout, Stripe test mode, ticket page with QR
- [ ] 3. Gate and admin: scanner page, event setup, sales view
- [ ] 4. Proof: k6 load tests, deploy to Vercel + Supabase (EU), Cloudflare in front

## Security notes

- Card data never touches this app: Stripe Checkout is hosted, so PCI scope stays at SAQ-A.
- Orders become `paid` only from a signature-verified Stripe webhook, never from the browser.
- Secrets live only in environment variables (see `.env.example`).
