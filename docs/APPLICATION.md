# Work Engine AI — Application Reference

AI co-worker that answers a business's customers on **WhatsApp and Telegram** 24×7: it uses the business's knowledge base, books appointments, captures leads, sends WhatsApp templates and remembers customers. Multi-tenant SaaS with a free trial, paid plans (Dodo Payments) and an admin panel.

- Production: `https://coworkai.zenautomations.in`
- Repository layout: npm workspaces monorepo

```
apps/api        Fastify API, workers, WhatsApp sockets, Prisma (PostgreSQL)
apps/web        Next.js 16 (App Router) web app: landing, auth, tenant app, admin
packages/shared Types, zod schemas, plan defaults, brand, provider list (used by both)
docker/         Caddyfile, start.mjs (container entrypoint)
docs/           This file
```

---

## 1. Architecture

```
Browser ──HTTPS──► Dokploy/Traefik (TLS) ──► Caddy :8080 ──┬─► web  (Next.js) :3000
                                                          └─► api  (Fastify) :4000
                                                                │  /api/*, /webhooks/*, /health
Telegram ──webhook──► /webhooks/telegram/:channelId ────────────┤
Meta (WhatsApp Cloud) ──webhook──► /webhooks/whatsapp/:id ──────┤
Dodo Payments ──webhook──► /webhooks/dodo ──────────────────────┤
WhatsApp Web (Baileys socket, outbound) ◄───────────────────────┤
                                                                ▼
                                    PostgreSQL 16 (app data + pg-boss queue schema "pgboss")
```

- **One container** runs migrations, then the API and the web server (`docker/start.mjs`). If either exits, the container restarts.
- The browser only talks to the web origin. Next.js rewrites `/api/*` to the API, so auth cookies stay first-party.
- **Background work** (same API process): pg-boss queues `inbound-message`, `summarize-conversation`, `minute-tick` (flow waits/timeouts, product auto-sync, trial expiry, daily expiry of unfinished checkouts), `knowledge-ingest`, `product-sync`, `billing-event` (payment webhooks); WhatsApp QR sockets; plan-settings refresh every 60 s.
- Must run as **a single API replica** (WhatsApp QR sessions are files on a volume and one socket per number).

### Tech stack

| Area     | Choice                                                                             |
| -------- | ---------------------------------------------------------------------------------- |
| API      | Node 24, Fastify 5, Prisma 6, zod, pg-boss 12                                      |
| Web      | Next.js 16, React 19, Tailwind CSS 4, TanStack Query, Radix UI, lucide icons       |
| DB       | PostgreSQL 16                                                                      |
| WhatsApp | Meta Cloud API (official) and Baileys 7 (WhatsApp Web via QR, unofficial)          |
| Telegram | Bot API webhooks                                                                   |
| AI       | Bring-your-own key: OpenAI, Anthropic, Google, Groq, OpenRouter, DeepSeek, Mistral |
| Payments | Dodo Payments, merchant of record (one-time payment per plan period)               |
| Email    | SMTP (Gmail app password) via nodemailer                                           |
| Deploy   | GitHub Actions builds the image → GHCR (public) → Dokploy pulls; Caddy + Traefik   |

---

## 2. Users, plans and access

### Roles

- **USER** — a business (tenant). All data is scoped to the user.
- **ADMIN** — platform owner. Sees `/admin`, can impersonate users. Seeded from `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

### Account lifecycle

1. **Sign up** (`POST /api/auth/signup`): account is created ready to use (email marked verified, approved), plan `TRIAL`, `trialEndsAt = now + trial days`. Default skills are enabled and an empty Agent is created. The admin gets an email if `ADMIN_EMAIL` and SMTP are set.
2. **Sign in** with the same email and password.
3. During the trial only the channels allowed by the Trial plan can be connected (default: Telegram).
4. After the trial, the agent stops replying until the user **buys a plan** (Billing → Dodo Payments), or an admin changes the plan.
5. Admins can suspend, delete, change plan, extend a trial, or impersonate.

### Plans

Defaults live in `packages/shared/src/plans.ts`; **admins edit them in Admin → Plans & pricing** (saved in `PlanSetting`, applied within 60 s).

| Plan    | Default price | Days | Default limits                                                                                                                |
| ------- | ------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------- |
| TRIAL   | ₹0            | 7    | 1 channel (Telegram), 300 AI replies, 10 skills                                                                               |
| STARTER | ₹499          | 30   | 3 channels (Telegram + WhatsApp QR), 1 QR number, 3,000 replies/month, 20 skills                                              |
| GROWTH  | ₹999          | 30   | 10 channels (all types incl. WhatsApp Business API), 3 QR numbers, 20,000 replies/month, unlimited skills, WhatsApp templates |

Editable per plan: name, tagline, price, days, "most popular", features list, and limits (`channels`, `whatsappSessions`, `messagesPerMonth`, `skills`, `channelTypes`, `templates`). `null` = unlimited.

### When does the agent reply? (`services/plan.ts → canReply`)

`status = ACTIVE` **and** approved **and** plan active (trial not expired, or `currentPeriodEnd > now`) **and** agent not paused **and** channel AI switch on **and** monthly AI replies below the limit **and** an AI key is configured.

---

## 3. End-to-end flows

### 3.1 Inbound message → AI reply

```
Telegram / Meta webhook  or  Baileys socket event
  → normalise (text, sender, name, phone, provider message id)
  → ingestInbound(): upsert Contact + Conversation, insert Message(IN, RECEIVED)
       dedupeKey = "<type>:<channelId>:<providerMsgId>"  (drops retries/duplicates)
  → enqueue "inbound-message"
worker processInbound():
  → skip if already finished / reply already SENT
  → owner number? → Boss Mode command, reply as SYSTEM
  → newer message from same customer? → skip (newest answers all)
  → channel aiEnabled? plan/limits/pause? AI key?  (else SKIPPED + EventLog explains why)
  → typing indicator
  → runAgent(): system prompt (agent personality + knowledge base + enabled skills
                + customer memory + tools) + last 16 messages
                → model call → tool calls (max 5 rounds) → final text
  → recordOutbound(): Message(OUT, ASSISTANT) → send via channel → SENT / FAILED(error)
  → maybe enqueue "summarize-conversation" (memory)
```

Retries: up to 4 attempts with backoff for retryable errors; then FAILED + `reply.failed` log.

### 3.2 Agent tools

| Tool                       | Needs                                                           | Effect                                              |
| -------------------------- | --------------------------------------------------------------- | --------------------------------------------------- |
| `book_appointment`         | skill                                                           | Appointment row; Google Calendar event if connected |
| `capture_lead`             | skill                                                           | Lead row; appended to the LEADS Google Sheet if set |
| `send_email`               | Gmail connected                                                 | Sends from the tenant's Gmail                       |
| `search_drive`, `read_doc` | Drive/Docs connected                                            | Read the tenant's files                             |
| `read_sheet`               | LOOKUP sheet                                                    | Searches rows (prices, stock…)                      |
| `send_whatsapp_template`   | Growth + Cloud API channel + approved templates marked "AI bot" | Sends a template to the customer                    |

### 3.3 Customer memory

- `Contact.profile` (JSON facts) and `Contact.summary` are refreshed every 8 customer messages.
- Long threads: after 24 unsummarised messages, older ones are compressed into `Conversation.summary`; `summarizedUntil` marks the cut. The agent then loads only newer messages.
- Shown in **Learning** and in the chat side panel.

### 3.4 Owner actions from the inbox (Conversations)

- **Reply** as the owner (`POST /api/conversations/:id/reply`) → Message role OWNER.
- **Send template** in a chat (`POST /api/conversations/:id/template`) — Cloud API, Growth.
- **New message** to a number with no chat yet (`POST /api/conversations/start`) — template only (WhatsApp rule). 10-digit numbers are treated as Indian (+91).
- Failed sends show "Not delivered" with the reason. Meta's later failure reports (status webhooks) mark the message FAILED.
- 24-hour rule: if the customer's last message is older than 24 h, only templates are delivered (UI warns).

### 3.5 Channels (Integrations → Channels)

| Type           | Connect                                                                                                                           | Inbound                                                      | Outbound                                |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------- |
| TELEGRAM       | Paste BotFather token → app calls `setWebhook` (secret token header)                                                              | `/webhooks/telegram/:channelId`                              | Bot API `sendMessage`                   |
| WHATSAPP_CLOUD | Phone number ID, WABA ID, permanent access token, app secret → paste callback URL + verify token in Meta, subscribe to `messages` | `/webhooks/whatsapp/:channelId` (HMAC `X-Hub-Signature-256`) | Graph API `/{phone-number-id}/messages` |
| WHATSAPP_QR    | Scan QR (Baileys)                                                                                                                 | socket `messages.upsert`                                     | socket `sendMessage`                    |

- Per-channel **AI bot replies** switch (`Channel.aiEnabled`): when off, messages are saved but not answered.
- QR sessions auto-reconnect (backoff, then every 5 min); logged-out sessions are wiped.

### 3.6 WhatsApp templates (Growth)

Integrations → Channels → **Templates**: enter WABA ID once → **Sync from Meta** (also subscribes the app to the WABA webhooks) → templates stored in `WhatsAppTemplate`. **New template** submits to Meta for review. Sending supports text values (numbered `{{1}}` or named `{{customer_name}}`), media headers (image/video/document link), URL-button suffixes, coupon codes. Carousel, LTO, Flow and catalog templates are not supported.

### 3.7 Payments (Dodo Payments)

Dodo Payments is the **merchant of record**: it sells the plan to the customer, takes the payment (UPI and
cards for India, cards elsewhere), collects tax (GST) and issues the tax invoice. Code: `billing/dodo.ts`,
`billing/apply.ts`, `routes/billing.ts`.

```
Billing → "Buy <plan>" → dialog: billing country (default India)
  POST /api/billing/checkout {plan, country}            (session user; not while impersonating; 10/min)
    → Payment(CREATED, provider "dodo", amountInr, days)
    → Dodo POST /checkouts (checkoutSessions.create):
        product_cart [{ product_id: plan.dodoProductId, quantity 1, amount: priceInr × 100 }]   (paise)
        customer {email, name}, billing_address {country}
        IN → billing_currency INR, allowed_payment_method_types [upi_intent, upi_collect, credit, debit]
        return_url  ${WEB_ORIGIN}${DODO_PAYMENTS_RETURN_PATH}?order=<orderId>   cancel_url … &cancelled=1
        metadata {orderId, userId, plan}; no discount codes, no currency switch, redirect immediately
    → Payment.checkoutSessionId = cks_… ; returns {orderId, checkoutUrl}
  Browser → window.location = checkoutUrl (Dodo hosted page, single use, expires after 24 h)
  Customer pays → Dodo redirects to /billing?order=…&payment_id=pay_…&status=…

Confirmation (never from the browser; whichever comes first, applied exactly once):
  a) POST /webhooks/dodo  (Standard Webhooks signature, webhook-id idempotency in BillingEvent)
       → billing-event queue → payment.succeeded → confirmPayment(orderId, payment_id)
  b) Return page polls GET /api/billing/orders/:orderId?payment_id=… every 2 s for 60 s (then 15 s)
       → confirmPayment(orderId, payment_id)
confirmPayment():  Dodo GET /payments/{id}
  metadata.orderId ≠ order          → ignored
  failed / cancelled                → Payment FAILED / CANCELLED (if still open)
  processing                        → remember payment id, wait
  succeeded but userId, currency or pre-tax amount (total_amount − tax) < price → REVIEW (no plan change,
                                      EventLog error + admin email; Admin → Users → "Mark as reviewed and apply")
  succeeded and all match           → applyPaidOrder()
applyPaidOrder()  (billing/apply.ts, provider-agnostic):
  one guarded UPDATE status → PAID (from CREATED/FAILED/CANCELLED) in the same transaction as the user:
  user.plan = plan, currentPeriodEnd = (same active plan ? old end : now) + days, subscriptionStatus "paid";
  EventLog billing.paid + AuditLog billing.paid
Other webhooks:
  payment.failed / payment.cancelled → FAILED / CANCELLED with a short reason (if still CREATED)
  refund.succeeded → REFUNDED + refundedAt, EventLog warning + admin email — no automatic downgrade
  dispute.opened   → EventLog error + admin email
  anything else    → 200, ignored
Minute tick, once a day: Dodo payments still CREATED after 24 h with no payment id → FAILED "Checkout expired"
```

One-time payments; nothing renews automatically. Payment statuses: `CREATED`, `PAID`, `FAILED`, `CANCELLED`,
`REFUNDED`, `REVIEW`. Rows from the previous payment provider stay in history, read-only (provider name shown).

Env: `BILLING_ENABLED`, `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY` (`whsec_…`),
`DODO_PAYMENTS_ENVIRONMENT` (`test_mode` | `live_mode`), `DODO_PAYMENTS_RETURN_PATH` (default `/billing`).
Online checkout is on when `BILLING_ENABLED` is true and both Dodo keys are set; each paid plan also needs its
Dodo product id in Admin → Plans (otherwise "This plan can't be bought online yet").

#### Affiliate coupons and signup source

- **Admin → Coupons & affiliates** creates a code (typed or generated, e.g. `CW-7K3QX9`) for an affiliate: % off
  (1–90), optional plans, usage limit (paid orders in total), last valid day, once per customer (default) and a
  private note. Codes can't be renamed (they are in shared links); coupons are switched off, never deleted.
- Each coupon has a **signup link** (`/signup?coupon=CODE&utm_source=<affiliate>&utm_medium=affiliate&utm_campaign=<code>`)
  and a **login link** for existing customers (`/login?…&next=/billing`). The browser remembers `coupon` and
  `utm_*` from any page for 30 days (last tagged link wins) plus the first external referrer
  (`lib/attribution.ts`). Signup stores them on the user; an unknown coupon is ignored, never an error.
- Checkout: the dialog pre-fills the signup coupon (or the remembered one) and prices it with
  `POST /api/billing/coupon`; `POST /api/billing/checkout {coupon}` checks it again (active, not expired, not
  used up, plan allowed, not already used by this user) and charges `round(price × (100 − %) / 100)`, at least ₹1.
  The Payment keeps `couponId`, `couponCode`, `discountPercent` and `listPriceInr`; `amountInr` is the
  discounted price, so Dodo's amount is checked against what we actually asked for.
- Usage limits count PAID orders. Two checkouts started at the same moment can both be paid and go one over the
  limit: a customer who paid is never refused.
- Admin → Users → user → **Source**: UTM source/medium/campaign/term/content, referrer and signup coupon.
  Coupon list: signups, paid orders and revenue (before tax) per coupon; **Uses** lists the orders and signups.

### 3.8 Boss Mode

Owner numbers (Agent Config) message the agent: `stats`, `info: …`, `product: …`, `faq: q | a`, `leads`, `appointments`, `pause`, `resume`, or plain language.

### 3.9 Schedules (removed in v3)

Scheduled messages were removed in v3. The `Schedule` table is kept until 2027-01-31 (see `docs/RUNBOOK.md`) and is no longer read or written. Use Flows for automated conversations.

### 3.10 Google integration

Tenant uses **their own** Google Cloud OAuth client (Integrations → Google): Gmail, Calendar, Sheets, Drive, Docs. Refresh token stored encrypted. Sheets can be attached as LEADS (append) or LOOKUP (read).

---

## 4. Security

- **Auth**: argon2id password hash (`auth/password.ts`), 15-minute access JWT cookie `pa_at` (httpOnly), rotating 30-day refresh token `pa_rt` (httpOnly, path `/api/auth`, single use, reuse revokes the family), CSRF double-submit cookie `pa_csrf` + `x-csrf-token` header.
- Web client refreshes once at a time across tabs (Web Locks) and only signs out on a real 401.
- **Tenant isolation**: request handlers use `req.db` (`db/tenant.ts`), which forces `userId` on every query of tenant models.
- **Encryption at rest** (AES, `ENCRYPTION_KEY`): AI keys, channel credentials, Google credentials/tokens.
- **Webhooks** verified: Telegram secret token, Meta HMAC-SHA256 (app secret), Dodo Payments Standard Webhooks (HMAC-SHA256 of `id.timestamp.body` with the `whsec_` key, 5-minute tolerance, webhook-id idempotency).
- Rate limits (global 600/min/IP, stricter on auth, webhooks per channel), helmet headers, HSTS (Caddy), admin audit log.

---

## 5. Database structure (PostgreSQL via Prisma)

Schema: `apps/api/prisma/schema.prisma`. Migrations: `apps/api/prisma/migrations/` (applied on container start with `prisma migrate deploy`). IDs are `cuid` strings. Tenant-owned tables have `userId` and cascade-delete with the user.

### 5.1 Enums

| Enum              | Values                                               |
| ----------------- | ---------------------------------------------------- |
| Role              | USER, ADMIN                                          |
| UserStatus        | ACTIVE, SUSPENDED                                    |
| Plan              | TRIAL, STARTER, GROWTH                               |
| ChannelType       | TELEGRAM, WHATSAPP_QR, WHATSAPP_CLOUD                |
| ChannelStatus     | DISCONNECTED, CONNECTING, QR, CONNECTED, ERROR       |
| Direction         | IN, OUT                                              |
| MessageRole       | USER, ASSISTANT, OWNER, SYSTEM                       |
| MessageStatus     | RECEIVED, PROCESSING, REPLIED, SKIPPED, FAILED, SENT |
| AppointmentStatus | CONFIRMED, CANCELLED, COMPLETED, NO_SHOW             |
| IntegrationStatus | PENDING, CONNECTED, DISCONNECTED, ERROR              |
| Frequency         | ONCE, DAILY, WEEKLY                                  |
| LogLevel          | INFO, WARN, ERROR                                    |
| SheetPurpose      | LEADS, LOOKUP                                        |
| EmailTokenType    | VERIFY_EMAIL, RESET_PASSWORD                         |

### 5.2 Relationships

```
User 1─1 Agent
User 1─1 GoogleConnection
User 1─* RefreshToken, ApiKey, UserSkill, Channel, Contact, Conversation, Message,
         Appointment, Lead, AgentSheet, EmailToken, IntegrationRequest, Schedule,
         EventLog, BillingEvent, Payment, WhatsAppTemplate, Skill(author), AuditLog(actor)
Skill 1─* UserSkill
Channel 1─* Conversation, Schedule, WhatsAppTemplate
Contact 1─* Conversation, Appointment, Lead
Conversation 1─* Message           (one conversation per channel + contact)
```

### 5.3 Tables

**User** — account, plan and billing state

| Column                                   | Type        | Notes                                 |
| ---------------------------------------- | ----------- | ------------------------------------- |
| id                                       | text PK     |                                       |
| email                                    | text unique |                                       |
| passwordHash                             | text        |                                       |
| emailVerifiedAt                          | timestamp?  | set at signup                         |
| approvedAt                               | timestamp?  | null = on hold (blocks the app)       |
| name                                     | text        |                                       |
| role                                     | Role        | default USER                          |
| status                                   | UserStatus  | default ACTIVE                        |
| plan                                     | Plan        | default TRIAL                         |
| trialEndsAt                              | timestamp?  |                                       |
| currentPeriodEnd                         | timestamp?  | paid access until                     |
| subscriptionStatus                       | text?       | "paid" after a confirmed payment      |
| pendingPlan                              | Plan?       | legacy, unused; drop after 2027-03-01 |
| (two legacy payment-provider id columns) | text?       | legacy, unused; drop after 2027-03-01 |
| bossNumbers                              | text[]      | owner phone numbers                   |
| lastLoginAt, createdAt, updatedAt        | timestamp   |                                       |

**RefreshToken** — `id, userId, family, tokenHash (unique), expiresAt, revokedAt?, impersonatorId?, userAgent?, ip?, createdAt`. Index userId, family.

**EmailToken** — `id, userId, type (EmailTokenType), tokenHash unique, expiresAt, usedAt?, createdAt` (password reset; legacy verification).

**Agent** (1 per user) — personality and knowledge base
`name, businessName, tone, language, greeting, instructions, emojis (bool), replyLength, isActive (pause switch), customized, businessDetails, productsServices, commonQuestions, provider?, model?, createdAt, updatedAt`.

**ApiKey** — `id, userId, provider, model, encryptedKey, last4, createdAt, updatedAt`. Unique (userId, provider).

**Skill** — skill library: `slug unique, name, description, category, icon, promptFragment, tools text[], isPublic, isBuiltin, authorId?`. 41 built-in skills seeded from `db/skills-catalog.ts`.

**UserSkill** — `userId, skillId, enabled`. Unique (userId, skillId).

**Channel** — `id, userId, type, name, status, encryptedConfig? (token / Meta credentials), webhookSecret (Telegram secret / Meta verify token), externalId? (bot @name / phone), lastError?, aiEnabled (default true), connectedAt?, createdAt, updatedAt`. Index userId, (type,status).

**Contact** — customer per channel type: `userId, channelType, externalId (chat id / wa id / jid), name?, phone?, profile JSON, summary, messageCount, firstSeenAt, lastSeenAt, updatedAt`. Unique (userId, channelType, externalId).

**Conversation** — `userId, channelId, contactId, summary, summarizedUntil?, lastMessageAt, lastMessage?, lastMessageDirection?, messageCount, createdAt`. Unique (channelId, contactId). Index (userId, lastMessageAt), (contactId). `lastMessageDirection` (IN / OUT, null for a chat with no messages) is the direction of the chat's newest message: written with every inbound message and, in the same transaction as the message row, with every AI, owner, template and flow message; the inbox's `needsReply` reads it instead of scanning messages.

**Message**

| Column                                                  | Type          | Notes                                                                       |
| ------------------------------------------------------- | ------------- | --------------------------------------------------------------------------- |
| direction                                               | Direction     | IN / OUT                                                                    |
| role                                                    | MessageRole   | USER (customer), ASSISTANT (AI), OWNER (you), SYSTEM (boss mode)            |
| content                                                 | text          | templates stored as rendered text                                           |
| dedupeKey                                               | text? unique  | inbound idempotency                                                         |
| externalId                                              | text?         | provider message id (wamid, Telegram id)                                    |
| status                                                  | MessageStatus | IN: RECEIVED→PROCESSING→REPLIED/SKIPPED/FAILED; OUT: PROCESSING→SENT/FAILED |
| error                                                   | text?         | skip reason or delivery error                                               |
| tokensIn / tokensOut                                    | int           | AI usage                                                                    |
| toolCalls                                               | JSON?         | `[{name, ok}]`                                                              |
| replyToId                                               | text?         | outbound reply → inbound id                                                 |
| processedAt, createdAt                                  | timestamp     |                                                                             |
| Index (conversationId, createdAt), (userId, createdAt). |

More Message indexes: (createdAt) for the admin overview, and the partial index `Message_ai_replies_idx` on (userId, createdAt) WHERE direction = OUT AND role = ASSISTANT for the monthly AI-reply quota and the per-customer limit (raw SQL, `CREATE INDEX CONCURRENTLY` in its own migration; Prisma cannot express partial indexes).

**Appointment** — `userId, contactId?, customerName, customerPhone?, customerEmail?, title, notes?, startsAt, endsAt, status, googleEventId?, createdAt`.

**Lead** — `userId, contactId?, name, phone?, email?, interest?, notes?, syncedToSheet, createdAt`.

**GoogleConnection** (1 per user) — `encryptedCredentials?, clientIdHint?, encryptedRefreshToken?, email?, scopes text[], status, settings JSON (calendarId), lastError?, connectedAt?`.

**Coupon** — affiliate discount: `code (unique, uppercase), percentOff (1–90), affiliateName, note?, active, maxRedemptions?, expiresAt?, plans Plan[] (empty = all paid), oncePerUser, createdById?`. Users point to it with `signupCouponId`; payments with `couponId` (+ `couponCode`, `discountPercent`, `listPriceInr`). Users also keep `utmSource/Medium/Campaign/Term/Content` and `signupReferrer`.

**AgentSheet** — `userId, spreadsheetId, tab?, name, description, purpose (LEADS|LOOKUP), title, createdAt`. Unique (userId, name).

**WhatsAppTemplate** — `userId, channelId, metaId?, name, language, category, status (APPROVED|PENDING|REJECTED|PAUSED|DISABLED), header?, body, footer?, variables (count of values needed), components JSON (Meta definition), useInAi, aiHint, syncedAt, createdAt, updatedAt`. Unique (channelId, name, language).

**Schedule** — `userId, channelId, name, recipient, message, frequency, nextRunAt, lastRunAt?, lastError?, enabled, createdAt`. Index (enabled, nextRunAt).

**Payment** — one order = one paid plan period

| Column                        | Type        | Notes                                                   |
| ----------------------------- | ----------- | ------------------------------------------------------- |
| orderId                       | text unique | `cw_<time>_<random>`, sent to Dodo in metadata          |
| plan                          | Plan        |                                                         |
| amountInr                     | int         | expected price before tax, at purchase time             |
| durationDays                  | int         | days granted                                            |
| status                        | text        | CREATED, PAID, FAILED, CANCELLED, REFUNDED, REVIEW      |
| provider                      | text        | `dodo`; older rows keep the previous provider (default) |
| providerPaymentId             | text?       | Dodo `payment_id` (indexed)                             |
| checkoutSessionId             | text?       | Dodo `session_id`                                       |
| currency                      | text        | expected currency, `INR`                                |
| amountPaidMinor               | int?        | what Dodo charged, paise, tax included                  |
| taxMinor                      | int?        | tax part of it                                          |
| cfPaymentId                   | text?       | legacy, unused; drop after 2027-03-01                   |
| error                         | text?       | reason for FAILED / CANCELLED / REVIEW                  |
| paidAt, refundedAt, createdAt | timestamp   |                                                         |

**PlanSetting** — admin overrides: `plan (PK: TRIAL|STARTER|GROWTH), data JSON (PlanJSON), updatedAt`.

**FeatureFlag** — `key unique, description, enabled, plans text[]` (e.g. `boss_mode`, `skill_creator`, `whatsapp_qr`).

**EventLog** — tenant-visible log (Logs page): `userId?, level, type (e.g. reply.no_api_key, billing.paid, channel.error), message, meta JSON?, createdAt`.

**AuditLog** — admin actions: `actorId?, action, targetType?, targetId?, meta JSON?, ip?, createdAt`.

**BillingEvent** — payment webhook idempotency: `eventId unique` (Dodo `webhook-id`), `userId?, type, payload JSON` (ids, type, status and amounts only — never customer or card details).

**ContactMessage** — landing page contact form. **IntegrationRequest** — "request a tool" form (`toolName, useCase, status`).

Queue tables live in schema `pgboss` (managed by pg-boss).

---

## 6. API reference

All tenant routes require the session cookie (or `Authorization: Bearer`) and CSRF header for writes.

**Auth** `/api/auth`: `POST signup`, `POST login`, `POST refresh`, `POST logout`, `GET me`, `POST password`, `POST forgot-password`, `POST reset-password`, `POST impersonation/exit` (legacy: `verify-email`, `resend-verification`).

**Tenant** `/api`

| Area      | Routes                                                                                                                                                                                                               |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard | `GET dashboard`                                                                                                                                                                                                      |
| Agent     | `GET agent`, `PUT agent/personality`, `PUT agent/knowledge`, `PUT agent/boss-numbers`, `GET agent/prompt-preview`, `PUT keys`, `DELETE keys/:provider`, `POST keys/test`                                             |
| Skills    | `GET skills`, `POST skills`, `PUT skills/:id`, `DELETE skills/:id`                                                                                                                                                   |
| Channels  | `GET channels`, `POST channels/telegram`, `POST channels/whatsapp-qr`, `POST channels/whatsapp-cloud`, `GET channels/:id/qr`, `PATCH channels/:id` (aiEnabled), `POST channels/:id/reconnect`, `DELETE channels/:id` |
| Templates | `GET channels/:id/templates`, `POST channels/:id/templates/sync`, `POST channels/:id/templates`, `PATCH channels/:id/templates/:tplId`                                                                               |
| Inbox     | `GET conversations`, `GET conversations/:id/messages` (optional `limit`, `before`, `after`, see below), `POST conversations/:id/reply`, `POST conversations/:id/template`, `POST conversations/start`                |
| Other     | `GET/PATCH appointments`, `GET leads`, `GET learning`, `DELETE learning/:id`, `GET logs`                                                                                                                             |
| Google    | `GET/DELETE integrations/google`, `PUT …/credentials`, `POST …/connect`, `GET …/callback`, `PUT …/settings`, `GET/POST/DELETE sheets`, `GET sheets/:id/preview`                                                      |
| Billing   | `GET billing`, `POST billing/coupon`, `POST billing/checkout`, `GET billing/orders/:orderId`                                                                                                                         |

**Thread pages** (`GET /api/conversations/:id/messages`). Without query parameters the response is unchanged: `{conversation, summary, contact, messages}` with the newest 300 messages, oldest first. Optional parameters (a message id must belong to this chat, else 400; `after` with `before` is 400):

- `limit=N` (1–300): the newest N messages, plus `hasMore` (older ones exist), `flow` (the same object as `GET conversations/:id/flow`) and `lastInboundAt` (the customer's newest message, for the 24-hour rule).
- `before=<id>` (with `limit`, default 50): `{messages, hasMore}`, the messages just before that one ("Load earlier").
- `after=<id>`: what the open chat polls with. The conversation, contact, summary, `flow` and `lastInboundAt`, the messages strictly newer than that one (up to 300), and `updates`: the 20 newest messages up to and including that one, so delivery-status changes (SENT → FAILED) still arrive. If more than 300 are newer, the newest page comes back with `reset: true`.

The inbox loads 50 messages, then polls with `after` every 5 s while the chat is active (15 s after 2 quiet minutes). The flow side panel reads `flow` from that poll instead of polling on its own.

**Caching.** `GET /api/dashboard` is cached per tenant for 60 s in the API process (`services/dashboard-cache.ts`). An entry is dropped when the user row changes (plan, trial, payment, approval: the key includes `User.updatedAt`), after any successful tenant write (non-GET), when a channel connects or disconnects in the background, and when the plan settings are edited. It also never outlives the trial end or paid period. The admin overview caches its all-tenant Message totals (series, 7-day counts, 30-day tokens) for 60 s; its live counters (failed replies, payments, approvals) are not cached. Both caches are per process; the app runs as one API process.

**Public** `/api/public`: `GET plans` (incl. `billingEnabled`), `GET coupons/:code`, `POST contact`.

**Admin** `/api/admin` (ADMIN only): `GET overview`, `GET users`, `GET/PATCH/DELETE users/:id` (plan, status, role, extend trial, approve, impersonate), `GET/POST/PUT/DELETE skills`, `GET plans`, `PUT plans/:id` (incl. `dodoProductId`), `DELETE plans/:id` (reset), `POST payments/:orderId/apply-review`, `GET/PUT/DELETE flags/:key`, `GET audit`, `GET/PATCH integration-requests`, `GET contact-messages`, `GET/POST coupons`, `PATCH coupons/:id`, `GET coupons/:id/uses`.

**Webhooks** `/webhooks`: `POST telegram/:channelId`, `GET|POST whatsapp/:channelId`, `POST dodo`.

**Health**: `GET /health`, `GET /health/ready` (DB check), `GET /web-health` (via Caddy).

---

## 7. Web app pages

| Area   | Pages                                                                                                                                                                                                                                  |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public | `/` landing (live pricing from `/api/public/plans`), `/terms`, `/refund-policy`, `/privacy`                                                                                                                                            |
| Auth   | `/signup`, `/login`, `/forgot-password`, `/reset-password`                                                                                                                                                                             |
| Tenant | `/dashboard`, `/conversations`, `/flows`, `/leads`, `/appointments`, `/learning`, `/agent` (Skills, Skill Store, Google Sheets, API Keys, Personality), `/knowledge`, `/integrations` (Channels, Google), `/billing`, `/logs`, `/docs` |
| Admin  | `/admin` overview, `/admin/users`, `/admin/users/:id`, `/admin/plans`, `/admin/contacts`, `/admin/requests`, `/admin/skills`, `/admin/flags`, `/admin/audit`                                                                           |

| Dev | `/dev/ui` component gallery (development builds only) |

Design: light-only green + white design system (tokens in `apps/web/src/app/globals.css`; components in `apps/web/src/components/ui/`). App shell: sidebar grouped Home / Inbox / Automation / AI Agent / Customers / Settings (240 px, collapses to 72 px, drawer on phones), ⌘K command palette, plan + usage pill, user menu (change password, sign out), page error boundaries with auto-reload after deploys.

Knowledge documents (`knowledge_docs` flag): `POST /api/knowledge/documents` (multipart, 10 MB, PDF/DOCX/TXT/MD by magic bytes, 20 uploads/hour) saves a PROCESSING `KnowledgeDocument` and queues `knowledge-ingest` (pg-boss, one at a time). The job extracts text (`unpdf`, `mammoth`; max 300 pages / 500,000 chars), chunks it (~1,200 chars, 150 overlap, headings kept) into `KnowledgeChunk` rows with a generated `tsv` column (GIN index, `simple` config) and deletes the temp file. `searchKnowledge()` uses `websearch_to_tsquery` + `ts_rank_cd` with an ILIKE fallback; `runAgent` adds up to 5 excerpts (6,000 chars) as one `<untrusted source="knowledge">` message and offers `search_knowledge`. Other routes: list, PATCH `{enabled,name}`, DELETE, `/:id/preview`, `POST /api/knowledge/search`. Limits: `knowledgeDocs`, `knowledgeChars`.

Products (`product_sheets` flag): `ProductSource` (GOOGLE_SHEET via `readSheet`, or PUBLIC_CSV built from a docs.google.com link, SSRF-safe) and `ProductItem` (generated `tsv`, GIN). `POST /api/products/preview` returns headers, 10 rows and a guessed column map; `POST /api/products/sources` saves and queues `product-sync`; the minute tick queues up to 5 sources not synced for 30 minutes. `searchProducts()` / `getProduct()` back the agent tools `search_products` / `get_product`. Other routes: list, PATCH, `/:id/sync` (6/hour), DELETE, `POST /api/products/search`. Limits: `productSources`, `productRows`.

Flows (`flows` flag): `Flow` (draft + published snapshot, version, trigger, priority, channelIds, fallbackPolicy), `FlowRun` (graph snapshot, vars, waiting/resumeAt, transitionSeq; partial unique index = one ACTIVE run per conversation), `FlowRunEvent` (timeline). Pure engine/validator/templates in `packages/shared/src/flow-*.ts`. `services/flows.ts#handleInboundFlows` runs in `processInbound` after Boss Mode and before the AI, under `pg_advisory_xact_lock(hashtext(conversationId))`, and sends after commit (`role SYSTEM`, `flowRunId`). The minute tick calls `tickFlows()` (resume waits, 24 h question timeout). Routes: `/api/flows` CRUD, `/validate`, `/publish`, PATCH enable/priority/channels (disable cancels runs), `/duplicate`, `/:id/runs`, `/runs/:runId`, `/templates`, and `/api/conversations/:id/flow` (+ `/start`, `/stop`, `/resume`).

Leads: `GET /api/leads` (latest 200) and `GET /api/leads.csv` (all, UTF-8 BOM, cells starting with = + - @ prefixed with '). Page: `/leads`.

v3: knowledge sources — `POST /api/knowledge/spreadsheets/preview`, `POST /api/knowledge/spreadsheets` (CSV/XLSX as Information or Products; `ProductSource.kind FILE_UPLOAD`), `POST /api/knowledge/sheets` (linked sheet as Information; `KnowledgeDocument.sourceKind` GOOGLE_SHEET / PUBLIC_SHEET, re-synced by the minute tick), `POST /api/knowledge/documents/:id/sync`, `GET /api/knowledge/sources`, `POST /api/knowledge/test`. Flows — new `tag_contact` node (`Contact.tags`), `Flow.fallbackConfig` (reprompts, exhaust action, timeout ≤ 72 h), builder ported from wacrm (see THIRD_PARTY_NOTICES.md). Dashboard adds a 30-day `series`; inbox list adds `needsReply` / `flowActive`; `GET /api/logs` accepts `type` and `days`; `GET /api/learning` accepts `search`; `GET /api/billing` adds flows / documents / product-row usage. Pages: `/flows`, `/flows/[id]` (full-bleed), `/leads`, `/knowledge`, Help at `/docs`. Schedules removed.

Feature flags for v2 features: `flows`, `knowledge_docs`, `product_sheets` — created OFF in production and ON in development/tests (a missing row behaves the same way); `/api/auth/me` returns them as `user.features`. Turn them on in Admin → Feature flags.

---

## 8. Configuration (environment)

| Variable                                                                                                                          | Purpose                                                            |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `APP_URL`                                                                                                                         | Public URL (→ `WEB_ORIGIN`, `PUBLIC_API_URL`); must be `https://…` |
| `POSTGRES_PASSWORD` (+ `POSTGRES_USER`, `POSTGRES_DB`)                                                                            | Database                                                           |
| `JWT_SECRET` (≥32 chars), `ENCRYPTION_KEY` (64 hex)                                                                               | Sessions, encryption at rest                                       |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`                                                                                                   | Seed admin; admin notifications                                    |
| `SMTP_HOST/PORT/SECURE/USER/PASS` (`SMTP_PASSWORD` alias), `MAIL_FROM` (`SMTP_FROM` alias)                                        | Email                                                              |
| `BILLING_ENABLED`, `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, `DODO_PAYMENTS_ENVIRONMENT`, `DODO_PAYMENTS_RETURN_PATH` | Payments (Dodo Payments)                                           |
| `BAILEYS_ENABLED`, `WA_SESSIONS_DIR`, `WA_GRAPH_VERSION`                                                                          | WhatsApp                                                           |
| `TRUST_PROXY` (default 2), `COOKIE_SECURE`, `AUTH_RATE_LIMIT_PER_MIN`, `LOG_LEVEL`                                                | Server                                                             |
| `API_MAX_MEMORY_MB`, `WEB_MAX_MEMORY_MB`                                                                                          | Memory caps for a 1 vCPU / 2 GB VPS                                |

---

## 9. Build, test, deploy

```bash
npm ci
docker compose up -d db          # local Postgres on :5433 (also used by tests)
npm run dev:api & npm run dev:web
npm run typecheck && npm run lint && npm test
docker compose up -d --build     # full production image locally on http://localhost:3000
```

Deploy: push to `main` → GitHub Actions **CI** (lint, typecheck, tests) and **Docker image** (build → `ghcr.io/aiwithsalman33/cowork-ai:latest`) → Dokploy **Deploy** (`docker-compose.prod.yml`: db, app, caddy). Dokploy domain → service `caddy`, port 8080, HTTPS (Let's Encrypt). Migrations run automatically on start. After a deploy allow 2–3 minutes for the app health check.

External setup checklist: Telegram bot token; Meta app (webhook callback + verify token, subscribe `messages`, permanent token, payment method); Dodo Payments (KYC, one "Pay what you want" one-time product per paid plan → Admin → Plans, API key, webhook `…/webhooks/dodo` + signing secret; see DEPLOY.md); Google Cloud OAuth client (redirect `…/api/integrations/google/callback`).
