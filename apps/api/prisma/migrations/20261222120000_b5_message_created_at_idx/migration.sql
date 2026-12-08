-- B5 (docs/OPTIMIZATION.md): the admin overview's 30-day series and 7-day counts filter Message on
-- createdAt across all tenants; without an index starting with createdAt that is a full scan.
-- CONCURRENTLY so a large Message table stays writable while it builds. It cannot run inside a
-- transaction, so this file holds this one statement only (Prisma then runs it without one).
-- If it fails half-way it leaves an INVALID index: DROP INDEX CONCURRENTLY IF EXISTS "Message_createdAt_idx";
-- then `npx prisma migrate resolve --rolled-back 20261222120000_b5_message_created_at_idx` and redeploy.
CREATE INDEX CONCURRENTLY "Message_createdAt_idx" ON "Message" ("createdAt");
