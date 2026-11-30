# Changelog

## Unreleased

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
