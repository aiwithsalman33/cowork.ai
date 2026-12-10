-- Small-VPS tuning: opening an inbox thread loads the contact's latest lead (Lead WHERE contactId = …),
-- and deleting a contact sets Lead.contactId to NULL. CONCURRENTLY (no write lock), so one statement per file.
CREATE INDEX CONCURRENTLY "Lead_contactId_idx" ON "Lead" ("contactId");
