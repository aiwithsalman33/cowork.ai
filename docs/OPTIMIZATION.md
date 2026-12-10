# Work Engine AI — Optimization review

- **Repo:** `aiwithsalman33/cowork.ai` @ `1694ea5` (main), 432 files, ~34k lines of TypeScript
- **Date:** 2026-12-08
- **Method:** a production build of the web app, with JavaScript measured per page (gzip), plus a read of every hot path in the API (message pipeline, inbox, dashboard, admin), the database indexes, the queue and the Docker image. No code was changed.

## Summary

The app is functionally solid. Most of the waste is in four places:

1. **Every page downloads ~150 KB (gzip) of Sentry**, even when Sentry is switched off.
2. **The inbox and the dashboard ask the database for far more than they show**, every few seconds.
3. **One query runs on every customer message** and gets slower as each tenant grows.
4. **The Docker image ships the web app's packages twice.**

| #     | Area    | Problem                                                                                                   | Impact   | Effort |
| ----- | ------- | --------------------------------------------------------------------------------------------------------- | -------- | ------ |
| F1    | Web     | Sentry bundled on every page (152 KB gz), even with no DSN                                                | **High** | S      |
| B1    | API     | Inbox list loads _every_ message of 40 chats every 10 s                                                   | **High** | S      |
| B2    | API     | Dashboard runs 17 queries (4 full-history scans) every 30 s                                               | **High** | M      |
| B3    | DB      | Monthly quota count scans all of a tenant's messages on every inbound message                             | **High** | S      |
| F2    | Web     | The shared-package barrel pulls zod + dagre (56 KB gz) into almost every page, including the landing page | Medium   | M      |
| F3    | Web     | recharts (117 KB gz) loads before the dashboard and admin pages render                                    | Medium   | S      |
| F5/B6 | Web+API | Open chat refetches 300 messages every 5 s                                                                | Medium   | M      |
| B7    | Docker  | Runtime image carries ~450 MB of web-only packages it never uses                                          | Medium   | M      |
| B5    | DB      | Admin overview scans the whole Message table every 60 s (no `createdAt` index)                            | Medium   | S      |
| B8    | API     | Two log lines for every request, including polling                                                        | Low      | S      |
| F4    | Web     | Command palette (cmdk, ~24 KB gz) loads on every app page                                                 | Low      | S      |
| B9    | API     | Small loops of awaited updates                                                                            | Low      | S      |
| C1    | Code    | One unused dependency; a few 600–900-line files                                                           | Low      | S–M    |

**Expected result after the High and Medium fixes:**

- Login page JS: ~275 KB → ~115 KB gz.
- Dashboard first load: ~495 KB → ~210 KB gz.
- Inbox polling: from thousands of rows per poll to ~40.
- The per-message quota check becomes an index-only count.
- Docker image: roughly 400–450 MB smaller.

---

## Measurements

### JavaScript per page (production build, gzip; the polyfill chunk only old browsers download is excluded)

| Page             | First-load JS (gz) | Big pieces                               |
| ---------------- | ------------------ | ---------------------------------------- |
| `/` landing      | ~336 KB            | Sentry 152 · zod+dagre 56                |
| `/login`         | ~275 KB            | Sentry 152                               |
| `/dashboard`     | ~494 KB            | Sentry 152 · recharts 117 · zod+dagre 56 |
| `/admin`         | ~501 KB            | Sentry 152 · recharts 117 · zod+dagre 56 |
| `/agent`         | ~438 KB            | Sentry 152 · zod+dagre 56                |
| `/conversations` | ~381 KB            | Sentry 152 · zod+dagre 56                |

Largest chunks: Sentry 480 KB raw / 152 KB gz (on **every** page); recharts 415 / 117; zod + dagre 190 / 56; React Flow 211 / 65 (editor only, already split correctly).

### Disk size of the heavy packages (root `node_modules`, which the runtime image copies in full)

`next` 210 MB · `@next` 97 MB · `@prisma` 77 MB · `@sentry` 64 MB · `prisma` 51 MB · `lucide-react` 44 MB · `@img` (sharp) 28 MB · `exceljs` 23 MB · `recharts` 12 MB · `baileys` 12 MB. The web app's standalone build already carries its own traced `node_modules` (48 MB).

---

## Findings

### F1: Sentry is downloaded on every page, even when it is off (High, S)

- **Where:** `apps/web/src/instrumentation-client.ts` does `import * as Sentry from '@sentry/nextjs'` at the top, so the whole browser SDK (including tracing) is bundled. The `if (dsn)` check only skips `init`, not the download.
- **Fix:**
  - Import Sentry dynamically, only when `NEXT_PUBLIC_SENTRY_DSN` is set, after the page has loaded (`requestIdleCallback`/`setTimeout`).
  - Use `@sentry/browser` with only the error integrations (no `browserTracingIntegration`, no replay), since traces and replays are sampled at 0 anyway.
  - Make `onRouterTransitionStart` a no-op unless Sentry has loaded.
- **Saves:** ~150 KB gz on every page.

### B1: Inbox list loads all messages of 40 conversations every 10 s (High, S)

- **Where:** `apps/api/src/routes/inbox.ts:53-58`: `message.findMany({ where: { conversationId: { in: ids } }, orderBy: { createdAt: 'desc' }, distinct: ['conversationId'] })`. Prisma runs `distinct` **in memory** on Postgres, so it fetches every message of those 40 chats and then keeps one per chat. The page polls this every 10 s (`conversations/page.tsx:535`).
- Also `include: { contact: true, channel: true }` loads each contact's full memory JSON and each channel's encrypted credentials on every poll.
- **Fix:**
  - Add `Conversation.lastMessageDirection` (and `lastMessageRole` if the UI needs it). Set it wherever `lastMessage`/`lastMessageAt` is set (`ingestInbound`, `recordOutbound`, owner replies, flow sends), backfill it in the migration, and drop the extra query. If that's not wanted, use one raw `SELECT DISTINCT ON ("conversationId") … ORDER BY "conversationId", "createdAt" DESC`.
  - Replace the `include`s with `select` of only the fields the DTO uses. Never load `encryptedConfig` or `profile` here.

### B2: Dashboard runs 17 queries, including 4 full-history scans, every 30 s (High, M)

- **Where:** `apps/api/src/routes/dashboard.ts:80-107`. All-time `message.count` ×3, plus today's count and `message.aggregate(_sum tokens)` over the tenant's entire history, all in parallel. The page refetches every 30 s (`dashboard/page.tsx:290`).
- With Prisma's pool at 8 connections (`docker-compose.prod.yml:41`), one dashboard load can take every connection and delay the message workers.
- **Fix:**
  - Replace the Message counts and sums with **one** SQL query using `COUNT(*) FILTER (WHERE …)` and `SUM(...)` over `"Message" WHERE "userId" = $1` (uses the `(userId, createdAt)` index).
  - Cache the whole dashboard payload in memory per user for 60 s (a single replica makes this safe), invalidated on plan change.
  - Change the poll to 60 s, and only while the tab is visible (React Query's default).
  - Optional later: a `UsageDaily(userId, day, inbound, outbound, tokens)` rollup updated by the minute tick.

### B3: Quota check scans all of the tenant's messages this month, on every customer message (High, S)

- **Where:** `services/plan.ts:32-35` `messagesThisMonth()` counts `direction='OUT' AND role='ASSISTANT' AND createdAt >= month start`. The only usable index is `(userId, createdAt)`, so Postgres reads every inbound **and** outbound message this month and filters. It is called from `canReply` on every inbound message, and from the dashboard and billing pages. A Growth tenant at 20k replies/month reads 40k+ rows per incoming message.
- `services/contact-limits.ts:14-23` has the same pattern, plus a join through `conversation`.
- **Fix:**
  - Raw-SQL migration: `CREATE INDEX CONCURRENTLY "Message_ai_replies_idx" ON "Message" ("userId", "createdAt") WHERE direction = 'OUT' AND role = 'ASSISTANT';`. Prisma can't express partial indexes, so add it in a migration and note it in `schema.prisma` with a `///` comment.
  - In `contactGate`, filter by the contact's conversation ids (one small lookup) instead of the relation join, so the same index is used.
  - Check both with `EXPLAIN ANALYZE` on seeded data (100k messages) and paste the before/after plans in the PR.

### F2: The shared package's barrel ships zod + dagre to almost every page (Medium, M)

- **Where:** `packages/shared/src/index.ts` re-exports everything (schemas, flows, flow engine, dagre layout). The landing page only needs `BRAND`/`whatsappLink` (`app/page.tsx:19`, `components/landing/*.tsx`), but importing from `@cowork/shared` pulls the 56 KB gz zod + dagre chunk into 14 pages, landing included.
- **Fix:**
  - Add subpath exports in `packages/shared/package.json` (`./brand`, `./plans`, `./schemas`, `./types`, `./util`, `./flows`, `./flow-engine`, `./flow-editor`, …) and `"sideEffects": false`.
  - Switch web imports to the narrowest subpath. Landing and pricing import only `brand`/`plans`; dagre/`flow-editor` only in the flow editor.
  - Keep the root export for the API (server bundle size doesn't matter).

### F3: recharts loads before the dashboard and admin pages render (Medium, S)

- **Where:** `app/(app)/dashboard/page.tsx:15`, `components/admin/charts.tsx:14`.
- **Fix:** move the charts into their own components and load them with `next/dynamic(() => import(...), { ssr: false, loading: <Skeleton/> })`.
- **Saves:** 117 KB gz from the first load of `/dashboard` and `/admin`.

### F5 / B6: An open chat refetches 300 messages every 5 s (Medium, M)

- **Where:** `conversations/page.tsx:326` (5 s) → `routes/inbox.ts` thread endpoint `take: 300` with `include: { contact: true, channel: true }`. The flow side panel also polls every 5 s (`components/flows/inbox-flow-panel.tsx:33`).
- **Fix:**
  - Add `?after=<lastMessageId>` (or `since=<createdAt>`) to the thread endpoint, returning only newer messages plus status changes for the last ~20 outbound messages (delivery ticks). The client appends.
  - Load the first page as 50 messages, with "Load earlier" pagination.
  - Fold the flow-panel state into the thread response, so there's one poll instead of two.
  - Back off polling to 15 s after 2 minutes without new messages, and go back to 5 s after the owner sends or a new message arrives.
  - Server-Sent Events can come later; polling is fine at this scale once it's incremental.

### B7: The runtime Docker image ships the web app's packages twice (Medium, M)

- **Where:** `Dockerfile:24, 35`. After `npm prune --omit=dev`, the **root** `node_modules` (with next, @next, @sentry/nextjs, lucide-react, recharts, @xyflow, sharp/@img …) is copied into the runtime image for the API. But the web app runs from `.next/standalone`, which already has its own traced `node_modules`.
- **Fix:** add a `deps-api` stage that installs only the API's and shared package's production dependencies (`npm ci --omit=dev --workspace=@cowork/api --workspace=@cowork/shared`, plus the Prisma client generated for the runtime), and copy that `node_modules` instead. Verify `prisma migrate deploy`, the API boot and the web server all still work.
- **Saves:** ~400–450 MB of image size, which means faster deploys and less disk use on the 2 GB VPS. Record the before/after `docker image ls` size in the PR.

### B5: Admin overview scans the whole Message table every 60 s (Medium, S)

- **Where:** `routes/admin/index.ts` overview, raw SQL `FROM "Message" WHERE "createdAt" >= since30 GROUP BY day`. There's no index starting with `createdAt`, so it does a sequential scan across all tenants. The page polls every 60 s (`app/admin/page.tsx:75`).
- **Fix:** add `@@index([createdAt])` on `Message` (or reuse the B2 daily rollup), and cache the admin overview for 60 s. The `channel.findMany({ distinct: ['userId'] })` there is also done in memory; use `groupBy` or a `COUNT(DISTINCT "userId")` raw query.

### B8: Two log lines for every request (Low, S)

- **Where:** Fastify's default request logging ("incoming request" + "request completed") at info level, including all the polling. In your Dokploy log that's ~100 lines in 4 minutes for one admin.
- **Fix:** `disableRequestLogging: true`, plus one `onResponse` hook that logs a single line at **info** for status ≥ 400 or responses slower than 1 s, and at **debug** otherwise. Keep `reqId`. This cuts log volume ~10× and saves CPU on the 1 vCPU box.

### F4: The command palette loads on every app page (Low, S)

`cmdk` sits in two chunks (~24 KB gz) pulled in by `app-shell.tsx`. Load the palette with `next/dynamic` on first ⌘K / search click.

### B9: Small loops of awaited updates (Low, S)

`services/flows.ts:350, 399` (cancelling runs one by one) and `services/trials.ts:11` (one `findFirst` per expired user). Use `updateMany` and one `findMany` with `userId in [...]`.

### C1: Code health (Low)

- `@radix-ui/react-avatar` is declared in `apps/web/package.json` but never imported. Remove it.
- Large files that are hard to change safely: `app/page.tsx` (900 lines), `routes/admin/index.ts` (752), `conversations/page.tsx` (692), `billing/page.tsx` (664), `knowledge/add-knowledge.tsx` (604). Split them into components or services when you next touch them. This isn't urgent and doesn't affect performance.
- `/dev/ui` is built into production but returns 404 there (correctly guarded). Fine to leave.

### Already good (no action)

- Next.js `output: 'standalone'`, a static landing page, and the flow editor (React Flow) already split into its own route.
- PDF/DOCX/XLSX parsers are lazy-loaded (`services/knowledge.ts:49, 53`); ingest runs with concurrency 1.
- Anthropic prompt caching is on (`llm/anthropic.ts:52`), history is capped at 16 messages, knowledge snippets at 6,000 characters, and replies at 700 tokens.
- Inbound worker concurrency 8 with a Prisma pool of 8 and Postgres `max_connections=40` is sensible for 1 vCPU.
- Public assets are tiny (52 KB) and fonts are self-hosted by `next/font`.

---

## Prompt for your coding agent

> Paste everything below the line into your coding agent at the repo root. It works on one branch and stops at one PR.

---

You are a senior performance engineer on **Work Engine AI**. Read `docs/OPTIMIZATION.md` (this file) and implement findings **F1, B1, B2, B3, F2, F3, F5/B6, B7, B5, B8, F4, B9, C1** in that order, one commit per finding ID.

Rules:

- Branch `perf/optimization` from `main`. **No behaviour changes** for users: same pages, same data, same API responses (new optional query params are fine). Keep the existing security rules (tenant isolation via `req.db`, no secrets in responses, rate limits).
- Database changes are additive only. The partial index (B3) goes in a raw-SQL migration using `CREATE INDEX CONCURRENTLY` (in its own migration file, since it can't run inside a transaction). Backfill new columns (B1) in the migration.
- **Measure before and after.** Put the numbers in the PR:
  - first-load JS (gz) for `/`, `/login`, `/dashboard`, `/conversations`, `/admin`, computed from the production build;
  - `EXPLAIN ANALYZE` for `messagesThisMonth`, `contactGate`, the inbox list and the admin series on seeded data (one tenant with 100k messages, 500 conversations);
  - API p95 for `GET /api/conversations`, `GET /api/conversations/:id/messages` and `GET /api/dashboard` (autocannon or k6, 20 connections, 30 s, against `docker compose up`);
  - `docker image ls` size of the app image.
- Tests: keep all existing tests green, and add tests for:
  - `lastMessageDirection` being set on inbound, AI, owner and flow messages;
  - the incremental thread endpoint (`after` returns only newer messages, and delivery status updates still arrive);
  - dashboard numbers identical before and after the SQL rewrite (same seed, same output);
  - the cache being invalidated on plan change;
  - Sentry not loading when there is no DSN (a unit test on the init helper).
- Verify that the Docker image still runs migrations, the API, the web app, Baileys QR, knowledge ingest (PDF/DOCX/XLSX) and Dodo checkout, using `docker compose up --build` and the smoke test in `docs/DEPLOY.md`.
- Update `docs/APPLICATION.md` (new column, new query params, caching), `CHANGELOG.md`, and add a short "Performance budget" section to `docs/DEPLOY.md`: landing ≤ 150 KB gz, app pages ≤ 250 KB gz first load, and no new heavy client libraries without `next/dynamic`.
- Open one PR, **"Performance: smaller bundles, cheaper polling, faster queries, slimmer image"**, with the before/after table, then **stop** for review.
