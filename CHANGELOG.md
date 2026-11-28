# Changelog

## Unreleased

### Phase 0 — leftovers

- Backups: `pg_dump` writes straight to the file (`-Fc -Z 6`), so a failed dump is never uploaded; every dump is checked with `pg_restore --list` first. New backups are named `*.dump` (`restore.sh` still accepts old `*.dump.gz`).
- Backups: retention runs only after a successful backup and always keeps the newest 7 database dumps.
- WhatsApp QR: logging out or deleting a channel also removes the one-time plaintext session backup.
- `docker/backup/test-backup.sh` tests the backup and restore scripts end to end.
