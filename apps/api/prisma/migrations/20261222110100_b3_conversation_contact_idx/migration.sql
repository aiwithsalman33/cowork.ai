-- B3: contactGate looks up a customer's conversations by contactId before counting their AI replies.
-- CONCURRENTLY (no write lock), so one statement per file.
CREATE INDEX CONCURRENTLY "Conversation_contactId_idx" ON "Conversation" ("contactId");
