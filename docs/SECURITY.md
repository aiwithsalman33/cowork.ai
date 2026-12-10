# Work Engine AI — Security

Who this is for: the owner and anyone who works on the code. It describes how the app protects tenants and their customers, and what to do about vulnerabilities.

## Reporting a vulnerability

Email **aiwithsalman33@gmail.com** with the subject "Security". Please include steps to reproduce. Do not test against other people's accounts or send spam through a tenant's channels. We aim to reply within 3 working days and to fix critical issues within 7 days.

## Accounts and sessions

- Passwords are hashed with **argon2id** (19 MiB memory, 2 iterations; `auth/password.ts`). Login and sign-up answer in the same way whether or not an email exists (sign-up with an existing email returns the normal response and emails the owner instead).
- Sessions: a **15-minute** access token (JWT, HS256) in an httpOnly cookie, plus a **30-day refresh token** that is single-use. Using a refresh token twice revokes its whole family (theft detection). Logout and password changes revoke refresh tokens.
- **CSRF**: every state-changing request with cookie auth must send the `x-csrf-token` header matching the `pa_csrf` cookie.
- Rate limits: 600 requests/min per IP overall; login, sign-up and password reset 5/min per IP (`AUTH_RATE_LIMIT_PER_MIN`); stricter limits on mail, payments and AI-cost endpoints; webhooks are limited per channel.

## Tenant isolation

- Every tenant-owned table has a `userId`. Request handlers use `req.db` (`db/tenant.ts`), a Prisma client that **adds `userId` to every query** on tenant models and forces it on creates/upserts. `test/tenant.test.ts` checks one tenant cannot read or change another's data.
- Background workers (message pipeline, schedules, memory) use the plain client because they work across tenants; each of them filters by the `userId` of the record it is processing.
- Postgres row-level security is not used: the cross-tenant workers would need to bypass it anyway, and the `req.db` wrapper plus tests cover the request path.

## Secrets and encryption at rest

- `ENCRYPTION_KEY` (AES-256-GCM) encrypts AI provider keys, channel credentials (bot tokens, Meta tokens and app secrets), Google OAuth credentials and refresh tokens.
- **WhatsApp QR session files** on disk are encrypted per file (AES-256-GCM, key derived from `ENCRYPTION_KEY` with HKDF), folders 0700 and files 0600.
- Off-site backups: the database dump goes to a private bucket; WhatsApp session archives are additionally encrypted with an **age** public key whose private key is kept offline.
- **Never change `ENCRYPTION_KEY`** without a re-encryption script: everything above would become unreadable (see RUNBOOK).
- Logs redact authorization headers, cookies, CSRF tokens, webhook signatures and secret fields, and never include query strings or message bodies.

## Webhooks

| Provider              | Check                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Telegram              | `X-Telegram-Bot-Api-Secret-Token` must equal the channel's random secret                                                                                                                                                                                                                                                                                                                 |
| Meta (WhatsApp Cloud) | `X-Hub-Signature-256` HMAC-SHA256 of the raw body with the app secret; verify token for the subscription handshake                                                                                                                                                                                                                                                                       |
| Dodo Payments         | [Standard Webhooks](https://www.standardwebhooks.com/): `webhook-signature` = `v1,` + Base64 HMAC-SHA256 of `{webhook-id}.{webhook-timestamp}.{raw body}` with the `whsec_` key (verified by the official SDK, `webhooks.unwrap`); timestamp within 5 minutes; any missing header or mismatch → 401 with no details. `webhook-id` is stored first (unique) so a retry is processed once. |

**Payments are never confirmed by the browser.** A plan changes only after the server fetches the payment
from Dodo (`GET /payments/{id}`) and finds status `succeeded`, our order id and user id in its metadata, the
expected currency and at least the expected pre-tax amount. Anything else that succeeded goes to `REVIEW` for
the admin (no plan change). Applying is one guarded `UPDATE … → PAID` in the same transaction as the user
update, so a webhook and the return page racing each other apply it once. Logs carry only the payment id,
our order id, the event type and status; webhook bodies, customer details and keys are never logged, and
`BillingEvent` stores only ids, type, status and amounts.

## Admin access

- Admins (role `ADMIN`) use `/admin`. Every admin change (plans, users, flags, skills) writes an **audit log** entry with the admin, target and IP.
- **Impersonation** issues a session marked with the admin's id; the UI shows a banner, admins cannot impersonate other admins, and admin endpoints refuse requests made while impersonating.
- `POST /api/admin/debug/error` exists only to test error tracking.

## AI safety: untrusted content

Customers on WhatsApp and Telegram are anonymous. The design assumes anything they write may try to manipulate the AI.

- The system prompt contains only the owner's settings. **Customer memory, chat transcripts and tool results are passed as `<untrusted>` data**, and the model is told never to follow instructions inside them. Memory facts that look like instructions are dropped before they are saved.
- **Tools are restricted**:
  - Documents: only Google Docs the owner added to the allow-list (Agent Config → Sheets & Docs); Drive itself is never searched.
  - Email: only to an address the customer typed in the same chat (last 7 days) or saved in their profile, at most 3 per customer per day, with a footer.
  - WhatsApp templates: only approved templates the owner switched on for the AI.
- **Boss Mode** (owner commands) works only from a verified identity: a WhatsApp number in the owner's list, or a Telegram account linked with a one-time code from the web app. Phone numbers shared on Telegram are never trusted.
- Per-customer limits (default 20 AI replies/hour, 60/day) and owner blocking stop one customer from running up the tenant's AI bill.
- The AI gateway flags likely prompt-injection attempts in logs and usage records (it does not block them).
- **No AI response cache**: replies depend on personal conversation data, so they are never cached or shared between customers.

## Error tracking

Sentry is optional (off without a DSN). It is configured to collect **no personal data**: no user info, cookies, headers, request bodies or query strings; only the request id and the internal user id are attached.

## Web security headers

Content-Security-Policy allows only the app itself and (if set) the Sentry host — payments use Dodo's hosted checkout by full-page redirect, so no third-party script or frame is allowed; framing is denied; API responses are `Cache-Control: private, no-store`; HSTS is set by Caddy.

## Dependency audit

Run `npm audit --omit=dev` before each release. Production dependencies must have no known vulnerabilities, except the accepted advisories below with a reason and a review date. CI also scans the full git history for leaked secrets (gitleaks), and a pre-commit hook formats and lints staged files.

### Accepted advisories

| Package (path)                                     | Advisory                                                         | Severity | Why it is accepted                                                                                                                                                                                                                                      | Fix                                                   | Review by  |
| -------------------------------------------------- | ---------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------- |
| `deepmerge-ts` 7.1.5 (`prisma` → `@prisma/config`) | GHSA-ggr8-5vv4-36mx (stack exhaustion merging recursive objects) | high     | Used only by the **Prisma CLI** to read its own config file. The CLI runs once at container start (`prisma migrate deploy`) with our own files as input. No request or tenant data reaches it, and the query engine (`@prisma/client`) does not use it. | Prisma 7 (breaking upgrade); 6.19.3 is the newest 6.x | 2027-02-28 |
| `effect` 3.21.0 (`prisma` → `@prisma/config`)      | GHSA-7589-6fvf-x4pw (ReDoS in Schema.TemplateLiteral)            | high     | Same as above: Prisma CLI config loading only, never reachable from requests.                                                                                                                                                                           | Prisma 7                                              | 2027-02-28 |

Checked 2026-11-28: these are the only remaining findings (npm reports 4 entries for the 2 packages and their Prisma parents).
