# CoWork AI — Runbook

Operational procedures for the production stack (`docker-compose.prod.yml` on the Dokploy VPS).
Commands below run on the VPS in the compose project directory (Dokploy → the app → **Open terminal**, or SSH).
Replace `dc` with `docker compose -f docker-compose.prod.yml` (Dokploy adds `-p <project>`; use the same project name).

## Targets

| Target                | Value            | Meaning                                                |
| --------------------- | ---------------- | ------------------------------------------------------ |
| Uptime                | 99.5 % per month | about 3.6 hours of downtime a month at most            |
| RPO (data loss)       | 24 hours         | nightly backups; worst case we lose the last day       |
| RTO (time to recover) | 2 hours          | from "server gone" to working again, using these steps |

Status page: _(add your status page link here, e.g. a free Better Stack or UptimeRobot status page)_

## Playbooks

### App container down (site or API not answering)

1. Dokploy → app → **Logs** for `app`. Look for the last error before it stopped.
2. `dc ps` — is `app` restarting? `dc logs --tail 200 app`.
3. Out of memory (`Killed`, code 137): restart (`dc restart app`); if it repeats, lower `API_MAX_MEMORY_MB` / `WEB_MAX_MEMORY_MB` or move to a 4 GB server.
4. Started right after a deploy → roll back (`docs/DEPLOY.md` → Roll back).
5. `prisma migrate deploy failed` in the logs → the database is unreachable or a migration failed; see the next playbook.

### Database down or disk full

1. `dc ps db` and `dc logs --tail 100 db`.
2. Disk: `df -h` on the VPS. Free space: `docker system prune -af` (removes unused images only), old Dokploy build caches, large log files.
3. If Postgres reports corruption or will not start: stop the app (`dc stop app`), then follow **Restore** below.

### Restore from backup

Follow "Backups & restore" below: scratch restore first, check row counts, then `--into-live` only if the live data is really lost.

### Many WhatsApp QR sessions logged out

1. Admin → Overview / Logs: `channel.logged_out` entries. WhatsApp logs out linked devices after long phone inactivity, a phone reset or a ban wave.
2. Tenants must open Integrations → Channels and scan the QR again. There is no server-side fix; tell affected tenants (email from Admin → Users).
3. If many happen at once right after an upgrade, check the `app` logs for session decryption errors and whether `ENCRYPTION_KEY` changed (it must never change). A plaintext backup of each session folder (`<folder>.plain-backup`) is kept until its first successful reconnect after the encryption upgrade.

### Meta (WhatsApp Business API) webhook failing

1. Meta → app → WhatsApp → **Configuration**: the callback URL must be `https://<domain>/webhooks/whatsapp/<channel id>` and `messages` must be subscribed.
2. Tenant's Integrations → Channels → **Templates → Sync from Meta** also re-subscribes the app to the account.
3. 401 in the app logs for `/webhooks/whatsapp/…` means the app secret saved in CoWork does not match Meta's: the tenant must re-add the number with the right secret.
4. Message sends failing with `(190)` → expired access token: the tenant needs a permanent System User token.

### Cashfree webhook failing (paid, but plan not active)

1. Cashfree → Developers → Webhooks → delivery logs for `https://<domain>/webhooks/cashfree`.
2. 400 `invalid signature` → `CASHFREE_SECRET_KEY` in Dokploy is wrong or from the other mode (sandbox vs production).
3. The customer can also open Billing → their payment; returning to `/billing?order_id=…` asks Cashfree directly and activates the plan if it was paid.
4. Last resort: Admin → Users → the user → Change plan (gives the plan's days) and note the order id.

### A tenant reports wrong AI behaviour

1. Ask for the conversation (Conversations shows every message, including tool calls).
2. Check Agent Config → Personality → **prompt preview** and the knowledge base: most "wrong answers" come from missing or outdated business details.
3. Check the AI key and model (cheap models follow instructions less well) and whether a fallback model answered (Usage records `fallback=true`).
4. If the customer tried to manipulate the bot, that conversation shows `injectionSuspected` in the logs; the tool restrictions in SECURITY.md limit what it could do.
5. Prompt change needed → edit `apps/api/src/llm/prompts/*`, bump `PROMPT_VERSION`, run `npm run prompts:export -w @cowork/api` and the evals (`evals/README.md`).

### Rotating `JWT_SECRET`

Changing it **signs everyone out** (all sessions become invalid). Set the new value in Dokploy → Environment, deploy, and expect users to sign in again. Do it after a suspected leak.

### `ENCRYPTION_KEY` — never rotate without a script

It decrypts AI keys, channel credentials, Google tokens and WhatsApp sessions. Changing it makes all of them unreadable (tenants would have to re-enter keys and re-scan every QR). If it ever leaks: write and test a one-off re-encryption script on staging first (decrypt with the old key, encrypt with the new), take a fresh backup, then run it with both keys set.

## Backups & restore

### What is backed up

| What                                                      | Where in the bucket                             | How                                                                |
| --------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------ |
| PostgreSQL database (all tenant data, payments, settings) | `db/coworkai-YYYYMMDD-HHMM.dump`                | `pg_dump -Fc -Z 6`, checked with `pg_restore --list` before upload |
| WhatsApp QR sessions (`wa_sessions` volume)               | `wa-sessions/coworkai-YYYYMMDD-HHMM.tar.gz.age` | tar + gzip, **encrypted with age**                                 |

- Runs every night at **02:30 IST** from the `backup` service (`docker/backup/backup.sh`).
- After a **successful** run only: deletes dumps older than `BACKUP_RETENTION_DAYS` (default 14), but always keeps the **newest 7** database dumps. A failed run deletes nothing.
- Test the scripts with `sh docker/backup/test-backup.sh` (needs `docker compose up -d db`).
- Pings `BACKUP_HEARTBEAT_URL` after each successful run, so an uptime monitor can alert when a night is missed.
- If the `BACKUP_S3_*` settings are missing, the service logs a warning and does nothing; it never stops the app.
- WhatsApp sessions are skipped (with a warning) when `BACKUP_AGE_RECIPIENT` is empty. They are never uploaded unencrypted.

### Settings (Dokploy → Environment)

| Variable                                                  | Example                                      | Notes                                            |
| --------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------ |
| `BACKUP_S3_ENDPOINT`                                      | `https://<account>.r2.cloudflarestorage.com` | Any S3-compatible store (R2, B2, S3, Wasabi)     |
| `BACKUP_S3_BUCKET`                                        | `coworkai-backups`                           | Create it first                                  |
| `BACKUP_S3_ACCESS_KEY_ID` / `BACKUP_S3_SECRET_ACCESS_KEY` |                                              | Key limited to this bucket                       |
| `BACKUP_S3_REGION`                                        | `auto`                                       | R2: `auto`; AWS: e.g. `ap-south-1`               |
| `BACKUP_S3_PROVIDER`                                      | `Cloudflare`                                 | rclone provider name; `Other` works for most     |
| `BACKUP_AGE_RECIPIENT`                                    | `age1…`                                      | Public key; keep the private key **offline**     |
| `BACKUP_RETENTION_DAYS`                                   | `14`                                         |                                                  |
| `BACKUP_HEARTBEAT_URL`                                    | `https://hc-ping.com/<uuid>`                 | Optional                                         |
| `BACKUP_ON_START`                                         | `false`                                      | `true` = one backup each time the service starts |

Use a storage account that is **separate from the VPS provider**, so losing the VPS account does not also lose the backups.

Create the age key pair once on your own computer: `age-keygen -o coworkai-backup.key`. The `age1…` line it prints is `BACKUP_AGE_RECIPIENT`. Store `coworkai-backup.key` in a password manager or offline. Without it the WhatsApp session backups cannot be opened.

### Run a backup now

```bash
dc exec backup /bin/sh /backup/backup.sh --now
dc logs --tail 50 backup        # check the result
```

### Restore

```bash
dc exec backup /bin/sh /backup/restore.sh --list                          # available dumps
dc exec backup /bin/sh /backup/restore.sh db/coworkai-20261128-2100.dump     # into a NEW scratch DB (old *.dump.gz files also work)
```

The scratch restore prints row counts for `User`, `Message` and `Payment`. Check them, then drop the scratch database (the script prints the command).

**Replacing the live database** (real disaster only):

1. Stop the app so nothing writes: `dc stop app`.
2. `dc exec backup /bin/sh /backup/restore.sh db/<dump> --into-live` and type the database name to confirm.
3. `dc start app`, then check `/health/ready` and sign in.

**WhatsApp sessions** (only if the volume is lost):

```bash
age -d -i coworkai-backup.key coworkai-YYYYMMDD-HHMM.tar.gz.age | tar -xzf - -C <restore-dir>
```

Copy the files into the `wa_sessions` volume with the app stopped. Sessions older than a few days may need a new QR scan anyway.

### Restore-test log

Do a scratch restore at least once a month and after any change to the backup setup.

| Date       | Dump                                             | Duration | Result                                                                              | By                    |
| ---------- | ------------------------------------------------ | -------- | ----------------------------------------------------------------------------------- | --------------------- |
| 2026-11-28 | local test dump (development stack, S3 stand-in) | 1 s      | OK: scratch DB created, row counts printed, WhatsApp archive decrypted with the key | Claude Code (Phase 1) |
|            |                                                  |          |                                                                                     |                       |

## Follow-up: drop the Schedule table (after 2027-01-31)

v3 removed Schedules from the app; the `Schedule` table and `Frequency` enum were kept so the v3 release had no destructive migration. After 2027-01-31, take a backup, then add a migration with `DROP TABLE "Schedule"; DROP TYPE "Frequency";`, remove the model, enum and the `schedules` relations from `schema.prisma`, and deploy.
