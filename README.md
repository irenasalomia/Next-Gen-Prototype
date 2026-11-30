# EPS ticketing prototype

A fan-first ticketing platform any organiser can use: named tickets, free transfers, fair resale,
dynamic pricing, and live insights. It **never oversells, even with thousands of buyers clicking at once**.

Built with Next.js, PostgreSQL and Stripe (test mode). **To put it online, follow [DEPLOY.md](DEPLOY.md).**

## What's in it

**Fans**
- **For you feed**: festivals by the artists you follow come first ("Because you follow Ian, Azteca and Playboi Carti"), with likes, share, and "notify me when tickets go on sale" for announced events. Beach, Please! 2027 and NIBIRU 2027 are seeded from public announcements
- **Stories and posts**: friends and artists in stories at the top; posts for ticket drops (live countdown), festivals ("Because you follow…", "Liked by Maria"), and what friends just bought ("Andrei got 2 tickets · Go with Andrei")
- **Friends**: add by email (people without an account get an invite); friends see which events each other is going to, nobody else does
- **Ticket drops with a virtual queue**: a countdown to the on-sale time; fans wait in a waiting room and get a *random* place when it opens (so refreshing or bots don't help), one place per account, a bot check on joining, 10 minutes to buy when it's their turn
- New fans pick artists at sign-up (Romanian acts and international artists who played Beach, Please! and NIBIRU)
- Search and categories under "All events"; event pages with photos, FAQs and fan resale
- Pick tickets → a 10-minute hold starts → add a name per ticket → send all tickets to yourself or each to its owner → pay on Stripe
- Sign in with an emailed 6-digit code (no passwords); the same code creates the account
- **My account**: wallet, favourites (artists, saved events, alerts) and history (every event you've been to, when you got in, your rating); profile photo
- Wallet tickets are small, equal cards; tap one for its **live code**, which changes every 10 seconds, so a screenshot or printout won't get in. **Transfer** a ticket (the old code stops working, the new owner gets one in their name); **resell** it at or below the price paid
- Free events skip payment

**Organisers** (`/org`)
- Create an event from one sentence ("Rooftop techno night at Linea, Bucharest, 5 June 2027 22:00. 300 general at 90 lei…"), then check and publish
- Upload up to 8 photos; choose EUR, RON, GBP or USD
- Switch transfers, resale and dynamic pricing on or off, per event, any time
- Announce an event before it goes on sale, set the on-sale time (it opens by itself) and switch on the queue; fans who asked to be told are emailed
- **Simulate the rush**: send up to 20,000 simulated fans, bots and declined cards at a hidden copy of an event, through the same queue and checkout functions real fans use, and watch it sell out with zero oversold
- **Live insights**, refreshed every 5 seconds: revenue, tickets sold and left per category, sales per day, people in checkout, check-ins, resales; show money in any of the four currencies
- **Build your own charts**: tickets, revenue or orders, split by ticket type, day, weekday, time of day or sales channel; save them to the dashboard
- Gate scanner on a phone camera (`/gate`), for organisers or staff with the gate password

## Proven by tests

| Area | Test | Result |
| --- | --- | --- |
| Rush | 1,000 buyers race for 100 tickets | Exactly 100 holds, 900 clean "sold out" replies |
| Rush | Same request 5 times at once | One order, stock taken once |
| Delivery | Two tickets, two emails | Each ticket issued to its own email |
| Payments | Webhook delivered twice; forged or old webhook | Tickets issued once; forgeries rejected |
| Payments | Paid after the hold ended | Re-reserved if stock is left, else refunded |
| Transfers | Stranger tries to transfer; wrong person accepts; accept twice | All refused |
| Transfers | Old QR after transfer; new QR | Old refused at the gate, new works |
| Resale | Price above face value | Refused |
| Resale | 10 buyers race for one listing | One hold |
| Resale | Slow buyer pays after the listing was resold | Refunded |
| Pricing | Dynamic pricing at 0%, 50%, 80% sold | Base, +10%, +20% |
| Gate | One QR scanned 10 times at once; wrong event | 1 valid, 9 "already used"; refused |
| Sign-in | Forged, altered or expired sessions; open redirects | Rejected |
| Input | Script tags in names, SQL in IDs, unknown currencies | Rejected |

```bash
npm run test:unit      # 49 tests: live codes, Stripe, validation, rate limits, sessions, sentence parser
createdb ticketing_test
DATABASE_URL=postgres://localhost/ticketing_test npm run test:db   # 52 database tests (wipes that DB)
```

## How it works

```
Browser ─> Cloudflare (cache, bot check) ─> Next.js on Vercel ─> PostgreSQL (Neon, EU)
                                                 │
                              redirect to pay ─> Stripe Checkout ─> signed webhook ─┘
```

- **The rules live in the database.** Every stock change, transfer and resale is one PostgreSQL function
  (`db/schema.sql`) running as a single transaction with guarded updates. `reserve_tickets` checks and
  takes stock in one `UPDATE … WHERE reserved + qty <= capacity`, so two buyers can never get the last ticket.
- **Only a verified Stripe webhook can mark an order paid**, never the browser. Card data never touches the app.
- **Tickets are live codes** that change every 10 seconds (like a bank's code generator): each ticket has its own key, the phone makes the code even without signal, and the gate accepts only a code from the last ~30 seconds. A transfer or resale voids the old ticket and issues a new one with a new key.
- **Sign-in codes** are stored as keyed hashes, expire in 10 minutes and allow 5 attempts; sessions are
  signed HttpOnly cookies.
- **Photos** are checked by their bytes, shrunk in the browser, and stored in PostgreSQL (no extra service).

## What's simulated in this prototype

- **Event drafting from a sentence** uses pattern rules (`src/lib/draft.ts`); production would use an AI model with the same output.
- **Email**: without `RESEND_API_KEY`, sign-in codes and transfer links are shown on screen (clearly marked demo mode).
- **Apple / Google Wallet** buttons explain that passes need developer accounts; tickets can be printed instead.
- **Currency conversion** on the dashboard uses fixed sample rates; payments always happen in the event's currency.
- **Resale payouts** to sellers are recorded but not paid out (Stripe Connect would do this).

## Project layout

```
db/schema.sql               tables, constraints and all business rules
db/seed.sql                 demo organiser + 5 fictional events
src/lib/                    db, inventory (fans), org (organisers), stripe, qr, session, auth, draft, mail
src/app/                    pages: discover, events, checkout, orders, tickets, transfer, login, org, gate
src/app/api/                orders, payments, transfers, resale, auth, organiser APIs, scan, photos
load/                       k6 race + spike tests
tests/                      unit + database tests
```
