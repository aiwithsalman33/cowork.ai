-- Inbound voice notes: download reference until transcribed, then the outcome.
ALTER TABLE "Message" ADD COLUMN "media" JSONB;
