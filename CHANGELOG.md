# Changelog

## Unreleased

### Voice notes and Indian languages

- **Voice notes:** customer voice messages on WhatsApp (QR and Cloud API) and Telegram are transcribed and answered.
  Transcription uses the business's own key, preferring the agent's provider: Groq (`whisper-large-v3`), OpenAI
  (`gpt-4o-mini-transcribe`) or Google Gemini. Without one of those keys the agent asks the customer to type, and
  the activity log says which key to add. Notes over 10 minutes or 20 MB are skipped. The inbox labels voice notes,
  and the download reference (including the WhatsApp media key) is dropped once transcribed. New column
  `Message.media` (migration `20261227100000_message_media`).
- **Languages:** the agent prompt (`agent@3`) now handles Tamil, Kannada, Malayalam, Telugu and Hindi mixed with
  English (Tanglish, Kanglish, Manglish, Hinglish), replying in the same mix and script; voice notes are answered in
  the language spoken.
- **Landing page:** shorter, with a looping strip of AI provider logos (OpenAI, Claude, Gemini, Groq, DeepSeek,
  Mistral, OpenRouter, Llama; from @lobehub/icons, MIT) and channels, plus a languages & voice section.
- **Local Docker:** `docker-compose.yml` reads database credentials and keys from `.env`;
  `node scripts/gen-env.mjs` generates strong ones (`--production` for a new Dokploy deploy).

### Rebrand to Work Engine AI and a new landing page

- **Name:** the product is now **Work Engine AI** everywhere people see it (site, app, emails' default sender,
  page titles, docs). Internal names stay the same so nothing breaks: database and Docker volume names
  (`coworkai`), sign-in token issuer, package names, image name, backup file names and the WhatsApp linked-device
  name.
- **Logo:** a new mark (a gear with a chat bubble on a green tile) and wordmark: `public/logo.svg`,
  `logo-light.svg`, `logo-mark.svg`/`.png`, the favicon and the Apple touch icon.
- **Landing page:** redesigned with a dark hero and product preview, a features grid, how it works, bring your
  own AI, use cases, pricing, FAQ, contact and a new footer. The nav is transparent over the hero.
- **Dokploy:** `dokploy.env.example` lists every production variable with notes.

### Small VPS tuning (1 vCPU, ~1.5 GB free RAM, ~10 GB free disk)

- **Database:** index on `Message.replyToId` (the "already answered?" check on every incoming message was a full
  scan) and on `Lead.contactId`. Built `CONCURRENTLY`.
- **Queue:** incoming messages wake their worker instantly (Postgres LISTEN/NOTIFY; ~40–60 ms instead of up to
  2 s); the other queues poll every 5–15 s instead of every 2 s; the queue's pool is 4 connections
  (`QUEUE_DB_POOL`) instead of 10.
- **Disk:** every container's Docker logs are capped at 30 MB; Caddy's access log is off; a daily cleanup removes
  expired sign-in tokens and old activity logs / AI usage / flow step events (`RETENTION_*_DAYS`, 90/180/90 days,
  0 = keep forever). Conversations and messages are never deleted.
- **Postgres:** tuned for one core and SSD (JIT off, WAL capped at 512 MB, queries over 1 s logged, idle
  transactions ended after 60 s), `max_connections=30`, `shared_buffers=80MB`; Prisma waits up to 20 s for a
  connection.
- **WhatsApp QR:** history sync is skipped on connect (less memory, online at once).
- Server steps (swap, Dokploy daily image cleanup, Docker log limits): `docs/DEPLOY.md` → "Small VPS checklist".

### Performance (docs/OPTIMIZATION.md)

Same pages, data and API responses; everything below is faster or smaller.

- **Smaller pages:** Sentry loads only when `NEXT_PUBLIC_SENTRY_DSN` is set, after the page is idle (early
  errors are still caught). The web app imports `@cowork/shared` by subpath, so zod and dagre leave pages that
  don't use them. Charts (recharts) and the ⌘K palette (cmdk) load when needed. First-load JS: landing
  337 → 198 KB gz, dashboard 495 → 229, admin 501 → 225, inbox 381 → 241, login 275 → 193.
- **Cheaper inbox polling:** the open chat loads 50 messages ("Load earlier messages" for more) and then polls
  only for new messages and status changes. The flow side panel no longer polls on its own. New optional
  query params on `GET /api/conversations/:id/messages`: `limit`, `before`, `after` (no params = unchanged).
- **Faster queries:** `Conversation.lastMessageDirection` (backfilled) replaces the per-poll scan for
  "needs reply". The dashboard reads Message numbers in one SQL pass and is cached for 60 s (dropped on any
  change by the tenant or to the plan). The admin overview's Message totals are cached for 60 s. Owner
  pause/stop of flow runs and the trial-expiry job batch their writes and lookups.
- **Database (additive):** column `Conversation.lastMessageDirection`; indexes `Conversation(contactId)`,
  `Message(createdAt)` and the partial `Message_ai_replies_idx`, all built `CONCURRENTLY` (see DEPLOY.md if
  one fails half-way).
- **Slimmer image:** the runtime image carries only the API's production packages (1.79 GB → 1.19 GB).
- **Quieter logs:** one line per request; info only for errors and responses over 1 s (`LOG_LEVEL=debug` for all).
- Removed the unused `@radix-ui/react-avatar` dependency. Web unit tests (`npm test -w @cowork/web`) run in CI.

### Affiliate coupons and signup source

- **Admin → Coupons & affiliates:** create a coupon per affiliate (own or generated code, % off up to 90, optional
  plans, usage limit, end date, once per customer) and copy its signup and login links. The list shows signups,
  paid orders and revenue per coupon, and **Uses** shows who signed up and paid with it.
- Links carry `coupon` and `utm_*` tags. The signup page shows the discount; Billing fills the coupon in at
  checkout, and the customer can also type one. The server checks the coupon again and charges the discounted
  price through Dodo.
- **Admin → Users → user → Source:** UTM source, medium, campaign, term, content, referrer and signup coupon.
- Database: new `Coupon` table and nullable columns on `User` and `Payment` (additive).

### Payments: Dodo Payments replaces Cashfree

- Plan purchases go through **Dodo Payments** (merchant of record: UPI and cards, GST and tax invoices by Dodo). Billing → Buy → choose the billing country → Dodo's hosted checkout → back to Billing, which confirms the payment with the server. No phone number and no third-party script any more.
- The price is still set in Admin → Plans: each paid plan needs a Dodo "Pay what you want" product id (`pdt_…`), and checkout charges the Admin price. Plans without one can't be bought online (warning badge in Admin).
- The plan is applied only after the server confirms the payment with Dodo's API (verified webhook or return page), exactly once. Payments where the amount, currency or user don't match wait in **Review**; admins apply them from Admin → Users → Payments. Refunds and disputes are logged and emailed to the admin; refunds never downgrade automatically.
- New payment statuses: Cancelled, Refunded, Under review. Billing history shows the provider, tax and payment id.
- Unfinished checkouts are closed after 24 hours.
- **Removed:** Cashfree checkout, webhook (`/webhooks/cashfree` → 404), settings (`CASHFREE_*`), CSP entries and the remaining Razorpay code. Old Cashfree payments stay in history, read-only. Database changes are additive; legacy columns are dropped after 2027-03-01 (RUNBOOK).
- New settings: `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, `DODO_PAYMENTS_ENVIRONMENT`, `DODO_PAYMENTS_RETURN_PATH`.

## v3

### Part 1 — Features on, Schedules removed

- Flows, Knowledge sources and Products are on for every tenant (flags stay as admin kill switches).
- Schedules removed from the app, API, worker and docs (table kept until 2027-01-31).

### Part 2 — Knowledge sources

- Add knowledge: documents (PDF/DOCX/TXT/MD), spreadsheet files (CSV/XLSX) and Google Sheet links, each used as Information or Products. Linked sheets re-sync every 30 minutes. Sources / Products / Business info / Test tabs.

### Part 3 — Flow builder on wacrm

- Builder ported from wacrm (MIT): readable 280 px cards, message previews, "+" on outputs, palette drag-and-drop, styled minimap, validation dock, autosave, undo/redo, phone simulator (WhatsApp/Telegram), runs and stats. New Tag contact node, regex answers, condition subjects, list sections, per-flow fallback policy. Card gallery list.

### Part 4 — Redesign

- New shell, dashboard (KPIs with sparklines, activity chart, setup checklist, channel health), 3-pane inbox, Agent with live preview, Leads with tags and drawer, Appointments week view, Learning search, Billing usage, Logs filters, searchable Help, new landing and split-screen auth.

### Phase 6 — Polish

- New Leads page (Customers → Leads) with search and CSV export (`GET /api/leads.csv`, formula-safe).
- In-app docs: "Create your first flow", "Upload knowledge documents", "Connect your products sheet".
- Pure flow editor helpers moved to `@cowork/shared` (tested with the engine).

### Phase 5 — Flow builder

- `/flows`: list with status, on/off switch, 30-day run counts, templates and usage meter.
- `/flows/[id]`: canvas editor (@xyflow/react) with autosave, undo/redo, copy/paste, multi-select, tidy layout, minimap, step palette, settings panel with character counters and a variable picker, live checks, publish. Read-only below 1024 px.
- Test chat that runs the real engine in the browser; Runs tab with timelines and busiest steps.
- Inbox: Flow panel (running flow, stop / resume, start a flow, turn AI back on after a handoff) and "Flow" labels on flow messages.

### Phase 4 — Flows engine

- Flows: chat flows with messages, buttons (1–3), lists (1–10), media, questions with validation, conditions, variables, lead saving, AI and human handoff, waits (1 min–24 h). Triggers: keyword, first message, any message, manual.
- Runs follow the published version, one active run per conversation (database-enforced), serialised with an advisory lock; escape words (stop, menu, human); owner replies pause the run; questions time out after 24 h.
- Native WhatsApp Cloud buttons/lists, Telegram inline keyboards, numbered menus on WhatsApp QR.
- Flow messages don't count toward the AI reply limit and run even when a channel's AI switch is off.
- Templates: Welcome menu, Lead capture, Appointment request, FAQ menu. Plan limit `flows` (1 / 5 / unlimited).

### Phase 3 — Products from Google Sheets

- Knowledge → Products: connect a Google Sheet (via the Google connection) or a public Google Sheets link, preview 10 rows, map columns (auto-guessed), sync on save, every 30 minutes, or with "Sync now" (6/hour).
- Prices like "₹1,299" are parsed; stock 0 is "out of stock". The agent gets `search_products` and `get_product` and a rule to quote prices exactly, only when the tenant has products.
- Plan limits: product catalogues (1/2/5) and product rows (500/2,000/10,000).

### Phase 2 — Knowledge documents

- Upload PDF, DOCX, TXT or Markdown files (10 MB, detected by content; old `.doc` is refused). A background job extracts the text, splits it into sections and indexes it with PostgreSQL full-text search. The original file is not kept.
- The agent gets the most relevant excerpts as untrusted data (never in the system prompt) and a `search_knowledge` tool, only when the tenant has documents.
- Knowledge page: Business info · Documents · Test tabs; preview, enable/disable, delete; usage meters.
- New plan limits (Admin → Plans): knowledge documents, knowledge characters, and (for later phases) product catalogues, product rows and flows.

### Phase 1 — Design system and app shell

- New light-only design tokens (green palette, Plus Jakarta Sans / Inter / JetBrains Mono, 8/12/16 px radius, soft shadows, reduced-motion support). Dark mode removed.
- Components: Button variants (primary, secondary, outline, ghost, danger, link; sm/md/lg; loading), IconButton, Checkbox, Radio, Combobox, underline and pill Tabs, StatusPill, SectionCard, StatCard, UsageMeter, DataTable (sticky header, sorting, loading/empty rows, pagination), Sheet, FileDropzone, KeyValue, CodeField, PageHeader breadcrumbs. Gallery at `/dev/ui` (development only).
- App shell: grouped sidebar (240 px, collapses to 72 px; drawer on phones), ⌘K command palette, plan and usage pill, change password in the user menu, slimmer dismissible trial banner.
- Feature flags `flows`, `knowledge_docs`, `product_sheets` (OFF in production, ON in development/tests); `/api/auth/me` returns them as `features`.

### Phase 0 — leftovers

- Backups: `pg_dump` writes straight to the file (`-Fc -Z 6`), so a failed dump is never uploaded; every dump is checked with `pg_restore --list` first. New backups are named `*.dump` (`restore.sh` still accepts old `*.dump.gz`).
- Backups: retention runs only after a successful backup and always keeps the newest 7 database dumps.
- WhatsApp QR: logging out or deleting a channel also removes the one-time plaintext session backup.
- `docker/backup/test-backup.sh` tests the backup and restore scripts end to end.
