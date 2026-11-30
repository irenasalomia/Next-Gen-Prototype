# Deploying the prototype

Everything runs on free tiers: **Neon** (database), **Vercel** (app), **Stripe test mode** (payments).
Email (Resend) and bot protection (Cloudflare Turnstile) are optional. Allow about 45 minutes.

## 1. Database: Neon

1. Sign up at neon.tech and create a project in **Europe (Frankfurt)**.
2. Open **SQL Editor**, paste all of `db/schema.sql` and run it. Then paste `db/seed.sql` and run it.
3. Open **Connect**, switch on **Connection pooling**, and copy the connection string (its host contains `-pooler`).

## 2. Secrets

Generate four random values (Mac/Linux: run `openssl rand -base64 48` four times) for
`SESSION_SECRET`, `QR_SECRET`, `CRON_SECRET` and `LOAD_TEST_SECRET`. Pick a `GATE_PASSWORD` of 12+ characters.

## 3. App: Vercel

1. Sign up at vercel.com with GitHub and **Import** the repo.
2. Add environment variables (see `.env.example`):
   - `DATABASE_URL` = the pooled Neon string
   - the secrets and `GATE_PASSWORD` from step 2
   - `ALLOW_NO_BOT_CHECK` = `true` (until step 6)
3. **Deploy**. Copy your site address (e.g. `https://ticketing-prototype.vercel.app`), add it as `APP_URL`, and **Redeploy**.
   If the build fails, copy the error from the build log.

## 4. Payments: Stripe (test mode)

1. Stripe dashboard → make sure **Test mode** is on → **Developers → API keys**: copy `sk_test_…` into Vercel as `STRIPE_SECRET_KEY`.
2. **Developers → Webhooks → Add endpoint**: URL `https://YOUR-APP.vercel.app/api/stripe/webhook`,
   events `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
3. Reveal the endpoint's **Signing secret** (`whsec_…`) → Vercel `STRIPE_WEBHOOK_SECRET` → **Redeploy**.

## 5. Email (optional)

Without it the site runs in **demo mode**: sign-in codes and transfer links appear on screen, which is
handy for reviewers. To send real emails: sign up at resend.com, verify a domain, then set
`RESEND_API_KEY` and `EMAIL_FROM` (e.g. `EPS Tickets <tickets@yourdomain.com>`).

## 6. Bot check: Cloudflare Turnstile (recommended)

Cloudflare dashboard → **Turnstile → Add widget** for your `vercel.app` domain (Managed). Put the keys in
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`, delete `ALLOW_NO_BOT_CHECK`, redeploy.

## 7. Free unpaid holds every minute

Vercel's free plan runs scheduled jobs only daily, so use cron-job.org (free):
URL `https://YOUR-APP.vercel.app/api/cron/expire-holds`, every minute, header `Authorization: Bearer <CRON_SECRET>`.
(The site also frees expired holds by itself when an event looks sold out.)

## 8. Try it

| Do | Expect |
| --- | --- |
| Open the home page | Beach, Please! 2027 with its logo first, then NIBIRU 2027 (announced, "Notify me") and the sample events |
| Sign up as a new fan | You pick artists; your feed then says why each festival is there |
| Buy 2 VIP tickets for Seaside Sound, choose "Send to each person" | 10-minute countdown, "who gets what" summary |
| Pay with `4242 4242 4242 4242`, any future date, any CVC | "You're going!" page; each ticket sent to its email |
| Pay with `4000 0000 0000 0002` | Stripe says declined; you can retry while the hold lasts |
| Sign in with the email a ticket went to → My account | Equal ticket cards; tap one for a live code that changes every 10 seconds |
| Transfer to another email, open the link, sign in as them, accept | New ticket in their name; the old QR is refused at the gate |
| Sign in as `organiser@example.com`, choose "I'm an organiser" | Live insights for the sample events |
| Create an event from one sentence, add a photo, publish | It appears on the home page straight away |
| Open `/gate` on your phone, scan a ticket twice | Green VALID, then red ALREADY USED |
| Scan a screenshot of a code after a minute | Red OLD CODE |
| Open GALAXIA 2027 before its on-sale time → Join the waiting room | Countdown; at zero you get a place in line, then "It's your turn" |
| Organiser → Insights → Simulate the rush (10,000 fans, 2,000 tickets) | Live numbers; sells out with 0 oversold |
| As the organiser, set NIBIRU 2027 to On sale | Fans who pressed "Notify me" are emailed (shown in the logs in demo mode) |

## 9. Load tests (optional, for the demo)

Install k6 (`brew install k6`). The `.sql` files can be pasted into Neon's SQL Editor if you don't have `psql`.

```bash
psql "$DATABASE_URL" -f load/setup.sql
k6 run -e BASE_URL=https://YOUR-APP.vercel.app -e SECRET=<LOAD_TEST_SECRET> load/race.js
psql "$DATABASE_URL" -f load/check.sql       # expect: 100 | 100 | 100 | t
psql "$DATABASE_URL" -f load/teardown.sql
k6 run -e BASE_URL=https://YOUR-APP.vercel.app load/spike.js
```

Clear `LOAD_TEST_SECRET` afterwards to switch the load-test endpoint off.

## Keeping it online for review

The brief asks for the link to work for at least 7 days after the deadline. Neon's free database
sleeps when idle and wakes on the next visit; Vercel's free plan stays up. Don't delete either project
before then.
