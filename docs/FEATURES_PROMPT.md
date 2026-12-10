# Master prompt: Flows, Knowledge documents, Products sheet, full redesign

> Saved from the owner's message (2026-11-28) so every phase can refer to it. Phases 1–6 run on the
> integration branch `feat/v2`; see `docs/DECISIONS.md` for choices made while running unattended.

---

You are a senior full-stack TypeScript engineer and product designer working on **Work Engine AI**, a live multi-tenant SaaS (AI agent answering a business's customers on WhatsApp and Telegram). You will add four things, phase by phase:

1. **Flows**: a visual canvas builder for chat flows (buttons, lists, questions, conditions), used on WhatsApp and Telegram, each flow can be enabled/disabled.
2. **Knowledge documents**: owners upload PDF / DOCX / TXT files; the agent answers from them.
3. **Products from Google Sheets**: owners connect a sheet; the agent reads all product rows from it.
4. **Full redesign**: the whole app (landing, auth, tenant app, admin) in a fresh **light green, light theme** design.

## Read first

1. `docs/APPLICATION.md`, `docs/SECURITY.md`, `docs/DEPLOY.md`, `docs/AUDIT-FIXES.md`.
2. Stack: npm-workspaces monorepo. `apps/api` = Fastify 5 + TS + Prisma 6 + PostgreSQL 16 + pg-boss. `apps/web` = Next.js 16 App Router + React 19 + Tailwind 4 + TanStack Query + Radix. `packages/shared` = zod schemas, plan defaults, types.
3. Key files: `services/pipeline.ts`, `channels/telegram.ts`, `channels/whatsapp-cloud.ts`, `channels/baileys.ts`, `channels/index.ts`, `llm/gateway.ts`, `llm/prompts/agent.ts`, `agent/runtime.ts`, `agent/tools.ts`, `integrations/google.ts` (`readSheet`), `db/tenant.ts` (`TENANT_MODELS`), `packages/shared/src/plans.ts`, `apps/web/src/app/globals.css`, `apps/web/src/components/ui/*`, `apps/web/src/components/app-shell.tsx`.
4. Reference repo for Flows: `https://github.com/ArnasDon/wacrm.git` (MIT), cloned outside this repo. Study `src/lib/flows/{types,engine,validate,edges,layout,fallback,timeout}.ts`, `src/components/flows/*`, `supabase/migrations/010_flows.sql`, `052_flow_run_integrity.sql` and their tests. Adapt, but rewrite data access for Prisma + Fastify + `tenantDb` (no Supabase calls or RLS assumptions); keep the header `Adapted from wacrm (MIT, © 2026 Arnas Donauskas)` in adapted files; add `THIRD_PARTY_NOTICES.md` with the MIT text; no dependency on wacrm.

## Hard constraints

- Single API replica on a 1 vCPU / 2 GB VPS. No Redis, no object storage, no pgvector, no new services. Heavy work (file parsing, sheet sync) runs in pg-boss jobs with memory-safe limits.
- Tenant isolation: handlers use `req.db`; every new tenant model in `TENANT_MODELS`; every `$queryRaw` filters `"userId" = ${userId}`; a cross-tenant test per new model.
- BYOK AI: never a platform AI key. Flows use no AI unless a node says so.
- Untrusted content: customer messages, documents, sheet cells and flow variables are data; anything in a prompt goes through `untrusted(source, text)`; never document text in the system prompt.
- Existing behaviour unchanged for tenants who don't use the new features (AI replies, Boss Mode, templates, schedules, billing); existing tests stay green.
- Keep the audit security work intact (`docs/AUDIT-FIXES.md`).

## Working rules (every phase)

- Baseline first (`npm ci`, `docker compose up -d db`, typecheck, lint, test). If red, stop.
- Branch per phase; small conventional commits; every behaviour gets tests (vitest, real test DB, `LLM_FAKE=true`, fetch stubbed for channel APIs).
- Additive, live-safe Prisma migrations with committed SQL.
- New request fields: zod with `.max()` caps in `packages/shared/src/schemas.ts`; thin routes, logic in `services/`.
- New env vars in `config.ts`, `.env.example`, `docker-compose.prod.yml`.
- New plan limits in `PlanLimits` with defaults, editable in Admin → Plans, enforced server-side, usage shown in the UI.
- UI from Phase 1 on uses the new design system only.
- End of phase: typecheck/lint/tests/build green; Playwright screenshots of changed pages at 375×812 and 1280×800; update `docs/APPLICATION.md` (and `docs/AUDIT-FIXES.md` if relevant); PR "Features — Phase N: <name>" with changes, tests, migrations, env vars, manual steps.

## Phase 1: design system and app shell

Light green on white, light theme only ("Linear/Stripe-level polish, fresh green identity").

- Tokens in `globals.css`; remove the `.dark` block, dark variant and `theme-toggle.tsx`. Palette: `--background #F6FAF7`, `--surface #FFFFFF`, `--surface-muted #F1F7F3`, `--border #E2ECE5`, `--border-strong #CFDDD3`, `--foreground #0F1F16`, `--muted-foreground #5B6B61`, `--primary #15803D` (hover `#166534`), `--primary-soft #DCFCE7`, `--primary-tint #F0FDF4`, `--ring #22C55E`; accents mint `#34D399`, teal `#0D9488`, sky `#0EA5E9`, amber `#F59E0B`, rose `#E11D48`, violet `#7C3AED` (each with a 10 % `-soft` tint); status success = primary, warning amber, danger `#DC2626`, info sky. WCAG AA.
- Fonts: Plus Jakarta Sans (headings 600/700), Inter (UI 400/500/600), JetBrains Mono (codes). Scale 12/13/14/16/18/20/24/30/36; body 14 px app, 16 px landing; tabular numbers for stats.
- Radius 8 inputs / 12 cards / 16 dialogs / full pills. Soft green-tinted shadows (`rgba(16, 60, 32, 0.06)`). 4/8 spacing. 150–200 ms ease-out motion; respect reduced motion.
- Components (Radix): Button (primary, secondary, ghost, outline, danger, link; sm/md/lg; loading), IconButton, Input, Textarea, Select, Combobox, Checkbox, Radio, Switch, Tabs (underline + pill), Badge/StatusPill, Card, StatCard (value, delta, sparkline slot), DataTable (sticky header, sorting, empty/loading rows, pagination), EmptyState, Skeleton, Toast (sonner), Dialog, Sheet, DropdownMenu, Tooltip, Progress/UsageMeter, FileDropzone, PageHeader (breadcrumbs), SectionCard, KeyValue, CodeField/CopyField, Avatar, ChannelIcon. Focus rings, keyboard support, correct aria. Dev-only `/dev/ui` page.
- App shell: sidebar 240 px (collapsible to 72, drawer on mobile) with groups Home (Dashboard), Inbox (Conversations), Automation (Flows, Schedules), AI Agent (Agent, Knowledge), Customers (Appointments, Leads, Learning), Settings (Integrations, Billing, Logs, Docs). Top bar: title/breadcrumbs, ⌘K command palette, plan + usage pill, notifications slot, user menu (profile, change password, sign out); slim dismissible trial/plan, maintenance and impersonation bars; error boundaries keep working.

## Phase 2: Knowledge base documents (PDF / DOCX / TXT / MD)

- `KnowledgeDocument { id, userId, name, mimeType, sizeBytes, status PROCESSING|READY|FAILED, error?, pages?, charCount, chunkCount, enabled, createdAt, updatedAt }`, `KnowledgeChunk { id, userId, documentId (cascade), ord, heading?, content ≤ 2,000, createdAt }` + generated `tsv` (`simple` config) with GIN index. Both tenant models. The original file is not stored.
- `@fastify/multipart` on `POST /api/knowledge/documents`: 10 MB, 1 file, 20/hour/user; PDF, DOCX, TXT, MD by magic bytes; `.doc` → 422. Save a PROCESSING row, hand bytes to a pg-boss job (temp file deleted in `finally`), return 202.
- Job `knowledge-ingest`: `unpdf` / `mammoth`; cap 300 pages / 500,000 chars; chunks ~1,200 chars with 150 overlap, keep headings; scanned PDF → FAILED with a clear message; 120 s timeout, 2 retries; never log document text.
- Plan limits `knowledgeDocs` (3 / 20 / 100), `knowledgeChars` (200k / 2M / 10M).
- Routes: list, PATCH `{ enabled, name }`, DELETE, preview (first 20 chunks), `POST /api/knowledge/search`.
- Retrieval: `searchKnowledge(userId, query, 5)` with `websearch_to_tsquery('simple')` + `ts_rank_cd`, enabled docs only, ILIKE fallback. In `runAgent`, one `untrusted('knowledge', …)` context message (≤ 5 snippets, ≤ 6,000 chars), never in the system prompt. Tool `search_knowledge`. Prompt rule about Business details, Knowledge and Products.
- UI Knowledge page tabs: Business info · Documents · Products · Test.
- Tests: validation, PDF/DOCX ingest, scanned PDF, limits, ranking, cross-tenant raw SQL, injection stays untrusted.

## Phase 3: Products from Google Sheets

- `ProductSource { id, userId, name, kind GOOGLE_SHEET|PUBLIC_CSV, spreadsheetId?, tab?, csvUrl?, headerRow, columnMap, status, lastSyncedAt?, rowCount, error?, autoSync, createdAt }`, `ProductItem { id, userId, sourceId (cascade), rowIndex, name, price?, currency?, sku?, stock?, category?, description?, imageUrl?, data, updatedAt }` + generated `tsv` + GIN. Limits `productRows` (500 / 2,000 / 10,000), `productSources` (1 / 2 / 5).
- Connect a Google Sheet (existing connection, `readSheet`, preview 10 rows, auto-guessed column map) or a public Google Sheets CSV (only `docs.google.com/spreadsheets/d/<id>`, converted server-side; SSRF-safe; 5 MB, 15 s). "Use as product catalog" for existing LOOKUP sheets.
- Job `product-sync`: on save, "Sync now" (6/hour), every 30 min for auto-sync (staggered). Upsert by rowIndex/SKU, delete missing, cap at the limit, parse prices like "₹1,299", EventLog `products.synced` / `products.sync_failed`.
- Tools `search_products { query, max_price?, category? }` (top 10) and `get_product { sku_or_name }`; prompt rule to quote prices exactly and say out of stock at 0.
- UI Knowledge → Products: sources list and searchable product table, test search.
- Tests: mapping, price parsing, sync, CSV allow-list (hosts, redirects, private IPs), search, isolation, limits.

## Phase 4: Flows engine (backend)

- `Flow` (name, description, enabled, status DRAFT|PUBLISHED, channelIds, triggerType KEYWORD|FIRST_MESSAGE|MANUAL|ANY_MESSAGE, triggerConfig, priority, draft, published, publishedVersion, publishedAt, fallbackPolicy, stats), `FlowRun` (flowVersion, conversationId, contactId, channelId, status ACTIVE|COMPLETED|HANDED_OFF|AI_HANDOFF|TIMED_OUT|PAUSED_BY_OWNER|CANCELLED|FAILED, currentNodeKey, vars, repromptCount, transitionSeq, waitingSince, timestamps, endReason) with a partial unique index (one ACTIVE run per conversation), `FlowRunEvent`. Tenant models; limit `flows` (1 / 5 / unlimited); flag `flows`. Runs use the published snapshot of their version.
- Node types in `packages/shared/src/flows.ts`: start, send_message, send_buttons (1–3), send_list (1–10), send_media (public URL), ask_question (validation + retry), condition, set_variable, save_lead, ai_agent, human_handoff, wait (1 min–24 h), end. Edges inside node configs by stable node keys.
- `flows/engine.ts` pure functions (trigger match, auto-advance ≤ 25, suspend, reply matching by id/number/title, conditions, interpolation with escaping and 500-char caps); `dispatch.ts` with `pg_advisory_xact_lock(hashtext(conversationId))` and optimistic `transitionSeq`; `validate.ts` (reachability, dangling edges, wired buttons/rows, no auto-advance cycles, chain ≤ 24, channel text/button/list limits, wait > 24 h warning, unique question keys); fallback (reprompt | ai_agent | human_handoff | ignore) and timeouts via the minute tick; escape words (stop, cancel, menu, agent, human); owner reply pauses the run.
- Pipeline order: dedupe → Boss → flows → AI. Flow messages are distinguishable and don't count toward the AI limit; flows need an active plan, respect maintenance, and run even when the channel AI switch is off.
- Channel adapters: WhatsApp Cloud native buttons/lists (+ parse reply ids), Telegram inline keyboards + `callback_query` (re-register webhooks on boot), WhatsApp QR numbered text menus; 24-hour window failures end the run with a clear log.
- API: flows CRUD, validate, publish, PATCH enable/priority/channels, duplicate, runs, run timeline, start/stop/resume from a conversation, templates. Disabling cancels active runs.
- Templates: Welcome menu, Lead capture, Appointment request, FAQ menu.
- Tests as listed (engine, validate, edges, fallback, timeout, integrity, pipeline, channels, disable, owner pause, limit, AI limit, isolation).

## Phase 5: Flow builder (canvas UI)

`@xyflow/react` v12. `/flows` list (status, enabled switch, 30-day run stats, templates, usage meter) and `/flows/[id]` editor (autosave, undo/redo, validate, test, publish, palette, canvas with minimap/auto-layout/multi-select/copy-paste, config panel from shared zod schemas with character counters and variable picker, validation panel). Node cards with colored accents and one handle per branch. Test simulator running the pure engine in the browser; "Send test to my phone". Runs view with timelines and per-node stats. Inbox side panel: active flow, stop/resume, start flow, "Flow" labels. Tests for edges/editor state and a Playwright flow walk-through. Below 1024 px: read-only.

## Phase 6: redesign every remaining page + polish

Restyle every page (landing, auth, dashboard, conversations 3-pane inbox, agent, integrations, appointments with week view, leads with CSV export, schedules, learning, billing, logs, docs, admin incl. new plan limits) with the Phase 1 system; responsive 375 / 768 / 1280; remove `dark:` classes; Lighthouse ≥ 85 performance / ≥ 95 accessibility on landing and dashboard; axe with no serious issues; updated e2e smoke tests. Update `docs/APPLICATION.md`, in-app `/docs` guides ("Create your first flow", "Upload knowledge documents", "Connect your products sheet") and `CHANGELOG.md`.
