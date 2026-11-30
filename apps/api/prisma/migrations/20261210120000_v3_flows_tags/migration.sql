-- v3 Part 3: contact tags (Tag contact node) and the per-flow fallback policy. Additive only.
ALTER TABLE "Contact" ADD COLUMN "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Flow" ADD COLUMN "fallbackConfig" JSONB;
