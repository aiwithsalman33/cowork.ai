-- B1 (docs/OPTIMIZATION.md): the inbox list reads the direction of each chat's newest message from the
-- conversation row instead of loading every message of 40 chats. Additive: a nullable column.
ALTER TABLE "Conversation" ADD COLUMN "lastMessageDirection" "Direction";

-- Backfill from the newest message of each conversation (same rule the old query used).
UPDATE "Conversation" c
SET "lastMessageDirection" = m.direction
FROM (
  SELECT DISTINCT ON ("conversationId") "conversationId", direction
  FROM "Message"
  ORDER BY "conversationId", "createdAt" DESC
) m
WHERE m."conversationId" = c.id;
