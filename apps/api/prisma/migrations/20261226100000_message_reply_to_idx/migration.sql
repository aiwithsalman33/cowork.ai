-- Small-VPS tuning: every inbound message asks "was this already answered?"
-- (pipeline.processInbound: Message WHERE replyToId = … AND status = 'SENT'), and so does the final-failure
-- path. Without an index on replyToId that is a full scan of Message, growing with every message.
-- CONCURRENTLY so Message stays writable while it builds; it cannot run in a transaction, so one statement.
-- If it fails half-way it leaves an INVALID index: DROP INDEX CONCURRENTLY IF EXISTS "Message_replyToId_idx";
-- then `npx prisma migrate resolve --rolled-back 20261226100000_message_reply_to_idx` and redeploy.
CREATE INDEX CONCURRENTLY "Message_replyToId_idx" ON "Message" ("replyToId");
