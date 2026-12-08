-- B3 (docs/OPTIMIZATION.md): the monthly AI-reply quota (messagesThisMonth, checked on every inbound
-- message) and the per-customer reply limit count only OUT/ASSISTANT rows; this partial index lets
-- them read just those. Prisma cannot express partial indexes (see the /// note on Message in
-- schema.prisma). CONCURRENTLY does not block writes, and cannot run inside a transaction, so this
-- file holds this one statement only. If it ever fails half-way: DROP INDEX CONCURRENTLY IF EXISTS
-- "Message_ai_replies_idx"; then `prisma migrate resolve --rolled-back <this folder>` and deploy again.
CREATE INDEX CONCURRENTLY "Message_ai_replies_idx" ON "Message" ("userId", "createdAt") WHERE direction = 'OUT' AND role = 'ASSISTANT';
