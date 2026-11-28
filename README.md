# Ticketing prototype

A secure ticketing platform that **never oversells, even with thousands of buyers clicking at once**.

Built with Next.js, PostgreSQL and Stripe (test mode). All four roadmap steps are built:
core engine, buyer flow, gate and admin, load tests. **To put it online, follow [DEPLOY.md](DEPLOY.md).**

## What a buyer can do

1. Open an event, choose ticket types and quantities, and enter a name for each ticket
2. Get a 10-minute hold, then pay on Stripe's hosted checkout page
3. Land on their order page, which shows one QR ticket per person

## What staff can do

- **Organisers (`/admin`)** see live sales per ticket type: sold, on hold, left, checked in and revenue.
  They can create events with ticket types, and put events on sale or close sales.
- **Gate staff (`/gate`)** scan tickets with a phone camera. Green means let them in; red means already
  used or fake; amber means a ticket for a different event. A code can also be typed in.
- Staff log in with a password (admin or gate role). Sessions are signed, HttpOnly cookies that
  expire after 12 hours. Gate staff can't open admin pages.

## What's proven

| Area | Test | Result |
| --- | --- | --- |
| Rush | 1,000 buyers race for 100 tickets, 200 at a time | Exactly 100 orders, 900 clean "sold out" replies |
| Rush | Same request sent 5 times at once (double-click) | One order, stock taken once |
| Payments | Stripe webhook delivered twice | Tickets issued once |
| Payments | Webhook with edited body, wrong secret, or older than 5 minutes | Rejected |
| Payments | Payment arrives after the hold expired | Re-reserved if stock is left, otherwise refunded |
| Gate | One QR code scanned 10 times at once | 1 valid, 9 "already used" |
| Gate | Ticket scanned at another event's gate | Refused, and the ticket stays unused |
| Staff | Forged, tampered or expired session; gate role editing itself to admin | Rejected |
| Staff | Login redirect pointing to another website | Blocked |
| Gate | Forged, edited or swapped QR codes | Rejected (HMAC-SHA256) |
| Stock | Unpaid holds pass 10 minutes | Stock returned automatically |
| Stock | App code tries to push stock over capacity | Database refuses (CHECK constraint) |
| Input | Script tags in names, SQL in IDs, bad emails, 11+ tickets | Rejected before reaching the database |
| Abuse | 11th buy attempt from one IP within a minute | Blocked (HTTP 429) |

The rush test takes about 16 seconds, mostly from starting 1,000 `psql` processes. The k6 tests in `load/` measure
real request latency against the deployed site.

## How it works

```
Browser ──> Cloudflare (cache, bot check, rate limits) ──> Next.js on Vercel ──> PostgreSQL
                                                                │
                                         redirect to pay ──> Stripe Checkout ──> signed webhook ──┘
```

- **Stock safety lives in the database.** Four PostgreSQL functions (`db/schema.sql`) each run as
  one transaction. `reserve_tickets` checks and takes stock in a single guarded `UPDATE`, so two buyers
  can never get the last ticket.
- **Orders become paid only from a signature-verified Stripe webhook**, never from the browser
  (`src/app/api/stripe/webhook/route.ts`).
- **Card data never touches this app.** Stripe hosts the payment page, which keeps PCI scope at SAQ-A.
- **Every buy request goes through these checks in order:** rate limit → schema validation (Zod) →
  Cloudflare Turnstile bot check → reserve → checkout (`src/app/api/orders/route.ts`).
- **Tickets are signed QR codes** (`src/lib/qr.ts`), so they can't be forged. The database accepts each one once.
- **Strict security headers** on every page: CSP, HSTS, no framing (`next.config.ts`).
- **Holds vs Stripe's 30-minute minimum.** Stripe sessions must stay open at least 30 minutes, but
  holds last 10. A late payment is re-reserved if stock remains, otherwise it's refunded automatically.

## Run it locally

Needs Node 20+, PostgreSQL 14+, and the [Stripe CLI](https://docs.stripe.com/stripe-cli).

```bash
npm install
cp .env.example .env.local            # then fill in the values
createdb ticketing_dev
DATABASE_URL=postgres://localhost/ticketing_dev npm run db:setup   # schema + demo festival

stripe login
npm run stripe:listen                 # copy the whsec_... it prints into STRIPE_WEBHOOK_SECRET
npm run dev                           # in a second terminal
```

Open http://localhost:3000 and buy tickets with Stripe's test card `4242 4242 4242 4242`
(any future expiry date, any CVC).

## Tests

```bash
npm run test:unit                     # QR, Stripe, validation, rate limiting, sessions (33 tests)
createdb ticketing_test
DATABASE_URL=postgres://localhost/ticketing_test npm run test:db   # concurrency (20 tests; wipes that DB)
```

## Project layout

```
db/schema.sql                 tables, constraints, the four stock functions
db/seed.sql                   demo festival with three ticket types
src/lib/                      inventory (DB), stripe, qr, validation, rate-limit, turnstile
src/app/events/[id]/          event page + buy form
src/app/orders/[id]/          hold status and QR tickets
src/app/api/orders/           buy step
src/app/api/stripe/webhook/   payment confirmation
src/app/api/cron/expire-holds/  frees unpaid holds (call every minute)
src/app/admin/                sales dashboard, new event form
src/app/gate/                 camera QR scanner
src/app/api/scan/             gate check
src/app/api/loadtest/         reserve endpoint for k6 (off unless LOAD_TEST_SECRET is set)
load/                         k6 race + spike tests, setup / check / teardown SQL
tests/                        unit + concurrency tests
```

## Roadmap

- [x] 1. Core engine: schema, reserve / expire / confirm / scan, concurrency tests
- [x] 2. Buyer flow: event page, checkout with holds, Stripe test payments, QR tickets
- [x] 3. Gate and admin: scanner page (phone camera), event setup, sales view, staff login
- [x] 4. Proof: k6 load tests, deployment guide (Vercel + Neon EU + Stripe + Turnstile)

## Known limits (prototype)

- Anyone with the order link can see its tickets. The link contains a random 122-bit ID, so it
  can't be guessed. Production would add login or an emailed magic link.
- The in-memory rate limiter is per server instance. Production uses Cloudflare rate-limiting rules.
