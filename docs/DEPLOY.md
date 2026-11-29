# CoWork AI — Deploying

Who this is for: whoever ships a change to production (today, the owner). Commands assume the Dokploy VPS unless noted.

## Environments

|              | Local                                                 | Staging (recommended)                                | Production                                     |
| ------------ | ----------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------- |
| URL          | http://localhost:3000                                 | e.g. https://staging.coworkai.zenautomations.in      | https://coworkai.zenautomations.in             |
| How it runs  | `docker compose up -d --build` (`docker-compose.yml`) | second Dokploy app, `docker-compose.prod.yml`        | Dokploy app, `docker-compose.prod.yml`         |
| Database     | local Postgres container (port 5433)                  | its **own** Postgres (never production's)            | production Postgres + nightly off-site backups |
| Telegram bot | a personal test bot                                   | a separate **test bot**                              | real customer bots                             |
| Cashfree     | sandbox or off                                        | `CASHFREE_ENV=sandbox` + sandbox keys                | `CASHFREE_ENV=production` + live keys          |
| Sentry       | off                                                   | `SENTRY_ENVIRONMENT=staging`                         | `SENTRY_ENVIRONMENT=production`                |
| AI           | your own key, or `LLM_FAKE=true`                      | `LLM_FAKE=true` for load tests, otherwise a test key | tenants' own keys; `LLM_FAKE` must stay false  |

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
4. **Environment**: copy `.env.example` and fill in at least `APP_URL`, `POSTGRES_PASSWORD`, `JWT_SECRET`, `ENCRYPTION_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`. Generate the secrets with the commands written in `.env.example`. **Keep `ENCRYPTION_KEY` safe and never change it** (see RUNBOOK).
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
2. Environment: same keys as production but new `POSTGRES_PASSWORD`, `JWT_SECRET`, `ENCRYPTION_KEY`; `CASHFREE_ENV=sandbox` with sandbox keys; `SENTRY_ENVIRONMENT=staging`; leave the backup variables empty.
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

## Database connections

Postgres runs with `max_connections=40`. Budget:

| User                                                           | Connections |
| -------------------------------------------------------------- | ----------- |
| App queries (Prisma, `connection_limit=8` in `DATABASE_URL`)   | 8           |
| Queue (pg-boss pool, default max 10)                           | 10          |
| Migrations at start, backup `pg_dump`, an admin `psql` session | ~3          |
| Headroom                                                       | ~19         |

If you raise Prisma's `connection_limit`, keep the total under 40 or raise `max_connections` in `docker-compose.prod.yml` (each connection costs memory on the 2 GB server).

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
