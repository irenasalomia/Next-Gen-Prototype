# Deploying the prototype

Everything below runs on free tiers: **Neon** (database), **Vercel** (app), **Stripe test mode**
(payments), **Cloudflare Turnstile** (bot check) and **cron-job.org** (background job).
Allow about 45 minutes the first time.

## 1. Database: Neon

1. Sign up at neon.tech and create a project in **Europe (Frankfurt)**.
2. Open **SQL Editor**, paste all of `db/schema.sql` and run it. Then paste `db/seed.sql` and run it.
3. On the dashboard, open **Connect**, switch on **Connection pooling**, and copy the connection string.
   The host must contain `-pooler`, because serverless apps open many connections at once.

Neon sleeps when idle and wakes on the next visit, so the site stays reachable during review week.

## 2. Secrets

Generate six random values. On a Mac or Linux, run this once for each:

```bash
openssl rand -base64 48
```

They go into `QR_SECRET`, `SESSION_SECRET` and `CRON_SECRET`, and into `ADMIN_PASSWORD`,
`GATE_PASSWORD` and `LOAD_TEST_SECRET`. The two passwords can be anything 12+ characters you'll remember.

## 3. App: Vercel

1. Sign up at vercel.com with GitHub and **Import** the `ticketing-prototype` repo.
2. Before deploying, add the environment variables from `.env.example`:
   - `DATABASE_URL`: the pooled Neon string
   - `APP_URL`: leave it out for now, then add it after the first deploy (e.g. `https://ticketing-prototype.vercel.app`)
   - the six secrets above
   - `ALLOW_NO_BOT_CHECK=true`, for now only (step 5 replaces it)
3. Click **Deploy**. The build reads the database, so `DATABASE_URL` must be set first.
4. Add `APP_URL` and redeploy (**Deployments → ⋯ → Redeploy**).

If the build fails, copy the error from the build log.

## 4. Payments: Stripe (test mode)

1. In the Stripe dashboard, make sure **Test mode** is on.
2. **Developers → API keys**: copy the secret key (`sk_test_…`) into Vercel as `STRIPE_SECRET_KEY`.
3. **Developers → Webhooks → Add endpoint**:
   - URL: `https://YOUR-APP.vercel.app/api/stripe/webhook`
   - Events: `checkout.session.completed` and `checkout.session.async_payment_succeeded`
4. Open the endpoint, reveal the **Signing secret** (`whsec_…`), and add it to Vercel as `STRIPE_WEBHOOK_SECRET`.
5. Redeploy. Buy a ticket with card `4242 4242 4242 4242`, any future date and any CVC.

## 5. Bot check: Cloudflare Turnstile

1. In the Cloudflare dashboard, open **Turnstile → Add widget**. Add your `vercel.app` domain and choose **Managed**.
2. Copy the site key into `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and the secret key into `TURNSTILE_SECRET_KEY`.
3. Delete `ALLOW_NO_BOT_CHECK` and redeploy.

## 6. Background job: free unpaid holds every minute

Vercel's free plan only runs scheduled jobs once a day, so use cron-job.org (free):

- URL: `https://YOUR-APP.vercel.app/api/cron/expire-holds`
- Schedule: every minute
- Header: `Authorization: Bearer <your CRON_SECRET>`

Even without it, the buy step frees expired holds itself when an event looks sold out.

## 7. Check it works

| Try | Expect |
| --- | --- |
| Open the home page | Seaside Sound Festival 2027 listed |
| Buy 2 VIP tickets with names, pay with 4242… | Order page shows 2 QR codes with the names |
| `/admin`, log in with `ADMIN_PASSWORD` | Sales show 2 VIP sold and the revenue |
| `/gate` on your phone, log in with `GATE_PASSWORD`, scan a QR | Green VALID with the name |
| Scan the same QR again | Red ALREADY USED with the time |
| `/admin/events/new`, create an event and put it on sale | It appears on the home page within a minute |

## 8. Load tests (optional, for the demo)

Install k6 (`brew install k6` on Mac). The `.sql` files can also be pasted into Neon's SQL Editor
if you don't have `psql`. Then:

```bash
psql "$DATABASE_URL" -f load/setup.sql
k6 run -e BASE_URL=https://YOUR-APP.vercel.app -e SECRET=<LOAD_TEST_SECRET> load/race.js
psql "$DATABASE_URL" -f load/check.sql       # expect: 100 | 100 | 100 | t
psql "$DATABASE_URL" -f load/teardown.sql

k6 run -e BASE_URL=https://YOUR-APP.vercel.app load/spike.js
```

Free tiers have limits on concurrency and requests. Treat results as proof of correctness under
contention, not as the production ceiling. Clear `LOAD_TEST_SECRET` after testing to switch the endpoint off.
