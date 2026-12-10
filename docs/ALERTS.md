# Work Engine AI — Alerts

Who this is for: the owner, who is also the on-call person. Each alert says what it watches, where to set it up and what to do first.

**Who gets alerted:** the owner (email + phone push). If a second person helps later, add them to every alert here and to the RUNBOOK.

## Uptime checks (set up once)

Use a free uptime monitor (for example UptimeRobot, Better Stack or healthchecks.io), checking every 1–5 minutes from outside the VPS.

| Check            | URL / type                                                           | Alert when           | First step                                                           |
| ---------------- | -------------------------------------------------------------------- | -------------------- | -------------------------------------------------------------------- |
| API and database | `https://coworkai.zenautomations.in/health/ready` (HTTP, expect 200) | 2 failures in a row  | RUNBOOK → "App container down" or "Database down"                    |
| Web app          | `https://coworkai.zenautomations.in/web-health` (HTTP, expect 200)   | 2 failures in a row  | RUNBOOK → "App container down"                                       |
| Nightly backup   | heartbeat check; put its ping URL in `BACKUP_HEARTBEAT_URL`          | no ping for 26 hours | RUNBOOK → "Backups & restore" → run a backup now, read `backup` logs |
| TLS certificate  | most monitors check expiry automatically                             | expires in < 14 days | Dokploy → Domains → re-issue the certificate                         |

## Error tracking (Sentry)

Only if `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` are set. In Sentry → **Alerts → Create alert rule** for the project:

| Rule        | Condition                                                   | First step                                                                    |
| ----------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------- |
| New issue   | "A new issue is created" (environment = production)         | Open it; the `request_id` tag matches the `x-request-id` in the app logs      |
| Error spike | "Number of events in an issue is more than 10 in 5 minutes" | Check the latest deploy; roll back if it started with it (DEPLOY → Roll back) |

## Replies failing

Customers not getting answers is the most important product failure.

- **Where to see it**: Admin → Overview → **"Failed replies (15 min)"** (counts `reply.failed` log entries across all tenants in the last 15 minutes).
- **Alert line**: more than **20** in 15 minutes. Sentry also receives each final reply failure (tag `feature=agent_reply`), so a Sentry alert "more than 20 events in 15 minutes for feature:agent_reply" gives the same signal automatically.
- **First step**: open Logs for one affected tenant. Common causes:
  - one AI provider is down → tenants with a fallback model keep working; others get the polite fallback reply;
  - a channel token expired → that tenant sees it in Integrations → Channels;
  - a bad deploy → roll back.

## Payments

- Dodo Payments dashboard → **Developer → Webhooks**: check the delivery logs for `https://<domain>/webhooks/dodo` after each deploy, and turn on failure notifications if your account offers them.
- Set `ADMIN_EMAIL`: payments that need review, refunds and disputes are emailed there. Admin → Overview shows **"Payments to review (30d)"** and **"Refunds (30d)"**.
- RUNBOOK → "Payment stuck", "Dodo webhook failing", "Refund issued".

## Cost and capacity

- VPS provider **billing alert** at about 2× the normal monthly bill.
- Disk: the uptime monitor's "keyword"/disk add-on, or a weekly look at Dokploy → Monitoring. Act above 80% (RUNBOOK → "Database down or disk full").
