# Work Engine AI — Deploying

Who this is for: whoever ships a change to production (today, the owner). Commands assume the Dokploy VPS unless noted.

## Environments

|              | Local                                                 | Staging (recommended)                                | Production                                        |
| ------------ | ----------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------- |
| URL          | http://localhost:3000                                 | e.g. https://staging.coworkai.zenautomations.in      | https://coworkai.zenautomations.in                |
| How it runs  | `docker compose up -d --build` (`docker-compose.yml`) | second Dokploy app, `docker-compose.prod.yml`        | Dokploy app, `docker-compose.prod.yml`            |
| Database     | local Postgres container (port 5433)                  | its **own** Postgres (never production's)            | production Postgres + nightly off-site backups    |
| Telegram bot | a personal test bot                                   | a separate **test bot**                              | real customer bots                                |
| Payments     | Dodo `test_mode` or off                               | `DODO_PAYMENTS_ENVIRONMENT=test_mode` + test keys    | `DODO_PAYMENTS_ENVIRONMENT=live_mode` + live keys |
| Sentry       | off                                                   | `SENTRY_ENVIRONMENT=staging`                         | `SENTRY_ENVIRONMENT=production`                   |
| AI           | your own key, or `LLM_FAKE=true`                      | `LLM_FAKE=true` for load tests, otherwise a test key | tenants' own keys; `LLM_FAKE` must stay false     |

## How a change reaches production

```
pull request / push to fix/** ─► CI: test (+coverage) · web-build · secrets-scan · smoke (non-blocking)
merge to main ─► CI again ─► image: ghcr.io/aiwithsalman33/cowork-ai:<sha> and :latest
              ─► deploy: calls the Dokploy deploy webhook, then waits until
                 /health shows release=<sha> and /health/ready returns 200 (fails after 5 minutes)
```

Production changes **only** after tests and the web build pass. Every image is tagged with its git sha, so any earlier version can be redeployed. Migrations run automatically when the container starts (`prisma migrate deploy`) and are always additive.

## First deploy (new server)

1. **VPS**: 1 vCPU / 2 GB is enough. Pick a region close to customers (India: Mumbai or Bangalore). Turn on the provider's **billing alert** (for example at 2× the normal monthly bill).
2. Install **Dokploy** on the VPS and point DNS: an `A` record for the domain → the VPS IP.
3. Dokploy → **Create service → Compose** → connect the GitHub repo, compose file `docker-compose.prod.yml`.
4. **Environment**: paste `dokploy.env.example` (every variable the production compose reads, with notes) and fill in at least `APP_URL`, `POSTGRES_PASSWORD`, `JWT_SECRET`, `ENCRYPTION_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`. For a new deploy, `node scripts/gen-env.mjs --production` writes a filled-in `.env.production` (gitignored) to paste. **Keep `ENCRYPTION_KEY` safe and never change it** (see RUNBOOK).
5. **Domains**: domain → service `caddy`, port `8080`, HTTPS on, certificate Let's Encrypt.
6. Deploy once from Dokploy, wait 2–3 minutes, then run the post-deploy checks below.
7. Do the one-time CI setup below, and the backup setup in `docs/RUNBOOK.md`.

## One-time CI setup (owner)

1. **Dokploy deploy webhook**: Dokploy → the CoWork app → **Deployments** → copy the **Deploy webhook URL**. GitHub → repository → **Settings → Secrets and variables → Actions → New repository secret**: `DOKPLOY_DEPLOY_WEBHOOK` = that URL.
2. **Turn off automatic deploys in Dokploy** (git push / registry auto-pull), so only the CI `deploy` job deploys: Dokploy → app → **General** → disable **Autodeploy**.
3. **GitHub environment**: Settings → Environments → **New environment** `production`. Optionally add yourself as a required reviewer, so every production deploy waits for your click.
4. **Branch protection** for `main` (Settings → Branches → Add rule): require a pull request; require the checks `test`, `web-build` and `secrets-scan`.
5. **Secret scanning**: Settings → Code security → turn on **Secret scanning** and **Push protection**.
6. Optional: `NEXT_PUBLIC_SENTRY_DSN` secret (browser error tracking), and `EVAL_OPENAI_API_KEY` secret (manual eval runs, see `evals/README.md`).

## Staging (recommended before risky changes)

1. In Dokploy create a **second compose app** from the same repo and `docker-compose.prod.yml`, with its own domain (e.g. `staging.…`) and its **own** database volume (a separate app gets separate volumes automatically).
2. Environment: same keys as production but new `POSTGRES_PASSWORD`, `JWT_SECRET`, `ENCRYPTION_KEY`; `DODO_PAYMENTS_ENVIRONMENT=test_mode` with test keys, test products and its own test webhook; `SENTRY_ENVIRONMENT=staging`; leave the backup variables empty.
3. Connect a separate **test Telegram bot** there, never a customer's bot.
4. To try a version: set `APP_IMAGE_TAG=<sha>` on staging and deploy; when happy, merge/deploy to production.

## Roll back

The app runs `ghcr.io/aiwithsalman33/cowork-ai:${APP_IMAGE_TAG:-latest}`. To go back to a known-good version:

1. Find the last good commit sha in GitHub → **Actions** (a green run on `main`) or **Packages → cowork-ai** (tags).
2. Dokploy → app → **Environment** → add `APP_IMAGE_TAG=<good-sha>` → **Save** → **Deploy**.
3. Check `https://coworkai.zenautomations.in/health` shows `"release":"<good-sha>"` and sign in once.
4. After the fix is merged and deployed, remove `APP_IMAGE_TAG` (back to the newest build).

Migrations only ever add columns and tables, so an older image runs fine against a newer database. If data itself is damaged, restore from backup: `docs/RUNBOOK.md` → Backups & restore.

## After every deploy (smoke test)

1. `https://coworkai.zenautomations.in/health` → `"release"` is the commit you deployed.
2. `https://coworkai.zenautomations.in/health/ready` → `{"ok":true,"db":"up"}`.
3. `https://coworkai.zenautomations.in/web-health` → 200.
4. Sign in; open Conversations.
5. Send one message to a test Telegram bot connected to your own account and check the reply arrives.
6. Admin → Overview: "Failed replies (15 min)" is 0 or close to it.

## Payments (Dodo Payments)

Dodo Payments is the **merchant of record**: it sells the plan to the customer, takes the payment (UPI and
cards in India, cards elsewhere), collects GST and issues the tax invoice. Checkout is a full-page redirect to
Dodo's hosted page; the plan is applied only after the server confirms the payment with Dodo's API (webhook or
return page). Flow and code: `docs/APPLICATION.md` §3.7.

### Settings (Dokploy → Environment)

| Variable                    | Value                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------ |
| `BILLING_ENABLED`           | `true` to show "Buy" buttons (with both keys set); `false` = "contact us to upgrade" |
| `DODO_PAYMENTS_API_KEY`     | Dodo → **Developer → API Keys** (a test key in test mode, a live key in live mode)   |
| `DODO_PAYMENTS_WEBHOOK_KEY` | Dodo → **Developer → Webhooks** → the endpoint's signing secret (`whsec_…`)          |
| `DODO_PAYMENTS_ENVIRONMENT` | `test_mode` or `live_mode`; must match the key and the webhook                       |
| `DODO_PAYMENTS_RETURN_PATH` | `/billing` (default): where Dodo sends the customer back, on `APP_URL`               |

### Products ↔ Admin → Plans

Prices live in **Admin → Plans**, not in Dodo, so they can change without touching Dodo:

1. In Dodo create **one one-time product per paid plan** (Starter, Growth) with **Pay what you want** enabled.
   The minimum you set there must not be above our price; the product's own price is not used.
   With affiliate coupons the charge can be as low as 10% of the price (90% off), so keep the minimum at or below
   the lowest discounted price you plan to offer (₹1 is safest), or Dodo refuses the checkout.
2. Paste each product id (`pdt_…`) into Admin → Plans → the plan → **Dodo Payments product ID** and save.
   A plan without one shows a warning badge and can't be bought online ("This plan can't be bought online yet").
3. At checkout we send `amount = Admin price × 100` (paise) for that product, so the Admin price is always the
   price charged. Test mode and live mode have **separate products**: paste the live ids when going live.

### Tax (GST): added on top of the Admin price

Dodo's payment object reports `total_amount` (tax included) and `tax` separately, and Dodo products have a
**tax-inclusive** setting. Our choice: **create the products with tax-inclusive switched off**, so Dodo adds GST
on top of the Admin price at checkout (₹499 plan → ₹499 + GST). The billing dialog says taxes are added at
checkout. Before confirming a payment the server checks `total_amount − tax ≥ Admin price` (the pre-tax
product amount); Billing → Payments shows the total and the tax.

If a product is set to tax-inclusive by mistake, the pre-tax part is below our price and every payment lands in
**REVIEW** instead of activating (safe: nothing is given away, the admin applies it after checking). The fix is
to switch the product back to tax-exclusive. We could not confirm Dodo's default for this setting from its
docs, so check it when creating each product.

### Webhook

Dodo → **Developer → Webhooks** → add `https://coworkai.zenautomations.in/webhooks/dodo`, subscribe to
`payment.succeeded`, `payment.failed`, `payment.cancelled`, `refund.succeeded` and `dispute.opened`, and copy
the signing secret into `DODO_PAYMENTS_WEBHOOK_KEY`. Webhooks are verified (Standard Webhooks), recorded once
per `webhook-id` and processed on the `billing-event` queue; the endpoint answers within milliseconds.

### Checks after enabling payments

1. Billing shows "Buy" buttons (not "contact us"); the Admin → Plans badges say "On sale online".
2. Test mode: buy Starter with Dodo's test UPI id (`success@upi`) or a test card from Dodo's docs. You return to
   Billing → "Payment successful", the plan and "active until" change once, Billing → Payments shows the row
   with tax, Logs show `billing.paid`, and Dodo's webhook log shows a 200.
3. Try `failure@upi` and the Cancel link: "Payment not completed" / "Payment cancelled, nothing was charged".

## Database connections

Postgres runs with `max_connections=30`. Budget:

| User                                                           | Connections |
| -------------------------------------------------------------- | ----------- |
| App queries (Prisma, `connection_limit=8` in `DATABASE_URL`)   | 8           |
| Queue (pg-boss pool, `QUEUE_DB_POOL=4`)                        | 4           |
| Queue LISTEN/NOTIFY listener (instant pickup of new messages)  | 1           |
| Migrations at start, backup `pg_dump`, an admin `psql` session | ~3          |
| Headroom                                                       | ~14         |

If you raise Prisma's `connection_limit` or `QUEUE_DB_POOL`, keep the total under 30 or raise `max_connections` in `docker-compose.prod.yml` (each connection is a Postgres process and costs memory).

## Small VPS checklist (1 vCPU, ~1.5 GB free RAM, ~10 GB free disk)

The stack's memory limits add up to about 1.35 GB:

| Container | Limit  | What it holds                                                       |
| --------- | ------ | ------------------------------------------------------------------- |
| app       | 900 MB | API (Node heap ≤ 384 MB) + web (Node heap ≤ 256 MB) + Prisma engine |
| db        | 320 MB | Postgres, `shared_buffers=80MB`, ≤ 30 connections                   |
| caddy     | 64 MB  | reverse proxy + compression                                         |
| backup    | 64 MB  | idles until the nightly dump                                        |

Do these once on the server (they are not in the code):

1. **Swap (safety net against the out-of-memory killer).** With ~1.5 GB free, a short spike (a big upload,
   a deploy that briefly runs old and new containers) can kill a container. 1 GB of swap absorbs it:
   ```bash
   sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swap.conf && sudo sysctl --system
   ```
2. **Old images.** Every deploy pulls a new image and keeps the old one. Turn on Dokploy → **Settings → Web
   Server → Daily Docker Cleanup**. It removes images no running container uses; a rollback simply pulls the
   older `:sha` again from GHCR. Check disk with `df -h /` and `docker system df`.
3. **Logs.** `docker-compose.prod.yml` caps every container at 3 × 10 MB of logs. Dokploy's own containers are not
   covered; to cap those too, put `{"log-driver":"json-file","log-opts":{"max-size":"10m","max-file":"3"}}` in
   `/etc/docker/daemon.json` and restart Docker (applies to containers created afterwards).

What keeps it light, in the configuration and background jobs:

- Inbound messages wake their worker at once (Postgres LISTEN/NOTIFY) instead of the queue polling every 2 s;
  the other queues poll every 5–15 s. The queue's own pool is 4 connections.
- A daily cleanup deletes expired sign-in tokens and old activity logs / AI usage records / flow step events
  (`RETENTION_*_DAYS`, 0 = keep forever). Conversations and messages are never deleted.
- Postgres is tuned for one core and an SSD (JIT off, WAL capped at 512 MB) and logs queries slower than 1 s:
  `docker compose logs db | grep duration` finds slow pages. Caddy writes no access log (the API logs requests).
- WhatsApp QR sessions skip history sync on connect (no download spike; online at once).

**What to watch** (`docker stats --no-stream`): the app container staying above ~800 MB, or the server swapping
all the time, means it is time for a bigger VPS. The biggest variable is **WhatsApp QR**: each connected QR number
holds a live connection in the API's memory, while Telegram and WhatsApp Business API numbers cost nothing while
idle. Before many customers connect QR numbers, measure: note the app's memory, connect one more QR number, and
compare. If the API nears its heap cap, raise `API_MAX_MEMORY_MB` and the app's `mem_limit` together, only if the
server has the RAM.

## Load test (staging only)

`load/k6-telegram.js` posts realistic Telegram updates to one **staging** channel. Never point it at production.

1. On staging set `LLM_FAKE=true` and deploy (no AI costs, deterministic replies).
2. Create a Telegram channel on staging (any bot token works; replies to Telegram will fail to deliver, which is fine for webhook load). Note its **channel id** (Integrations → Channels, or the `Channel` table) and its **webhook secret** (the `webhookSecret` column).
3. Run (k6 installed locally):
   ```bash
   k6 run -e BASE_URL=https://staging.coworkai.zenautomations.in -e CHANNEL_ID=<id> -e SECRET=<webhookSecret> load/k6-telegram.js
   ```
4. Pass criteria: `http_req_failed < 1%` and webhook `p(95) < 500 ms` (the script fails otherwise). Ramps to 50 virtual users over 2 minutes and holds for 3.
5. Afterwards set `LLM_FAKE=false` (or remove it) on staging.

## Performance budget

First-load JavaScript, gzipped, from the production build (`docs/OPTIMIZATION.md`):

| Pages                                                            | Budget   |
| ---------------------------------------------------------------- | -------- |
| Landing (`/`)                                                    | ≤ 150 KB |
| App pages (`/login`, `/dashboard`, `/conversations`, `/admin` …) | ≤ 250 KB |

- No new heavy client library (charts, editors, date pickers, SDKs) in a page's first load: load it with
  `next/dynamic` (or a dynamic `import()`) where it is used. Import `@cowork/shared` by subpath
  (`@cowork/shared/types`, `/constants`, `/flows` …) in the web app, not the package root.
- Measure: `npm run build -w @cowork/shared && npm run build -w @cowork/web`, then
  `node load/perf/bundle-size.mjs` (table per page, with the large libraries each page loads).
- Where it stands (2026-12, after the optimization work): `/` 198 KB and `/agent` 298 KB are still over budget;
  `/login` 193, `/dashboard` 229, `/conversations` 241, `/admin` 225 KB are within it. About 125 KB of every
  page is the React + Next runtime; the next step for `/` is moving the app-only providers (React Query,
  tooltips, toasts) from the root layout into the signed-in layout.

### Database migrations that build indexes

Indexes on large tables (`Message`) are built with `CREATE INDEX CONCURRENTLY`, one statement per migration file
(it cannot run inside a transaction), so the table stays writable during the deploy. If such a migration fails
half-way, Postgres leaves an INVALID index and the app does not start (`prisma migrate deploy` fails). Fix:
`DROP INDEX CONCURRENTLY IF EXISTS "<index name>";`, then
`npx prisma migrate resolve --rolled-back <migration folder>` (in the app container, `apps/api`), then deploy again.
The migration file's header names its index.

### Request logs

The API writes one `request completed` line per request: at `info` only for errors (status ≥ 400) and responses
slower than 1 s, at `debug` otherwise. Set `LOG_LEVEL=debug` to see every request while debugging.
