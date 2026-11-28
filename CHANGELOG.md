# Changelog

## Unreleased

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
