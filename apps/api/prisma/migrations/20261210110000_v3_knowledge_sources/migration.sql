-- v3 Part 2: knowledge sources (spreadsheet files and linked Google Sheets). Additive only.
CREATE TYPE "KnowledgeSourceKind" AS ENUM ('FILE', 'SHEET_FILE', 'GOOGLE_SHEET', 'PUBLIC_SHEET');
ALTER TYPE "ProductSourceKind" ADD VALUE 'FILE_UPLOAD';

ALTER TABLE "KnowledgeDocument" ADD COLUMN "sourceKind" "KnowledgeSourceKind" NOT NULL DEFAULT 'FILE';
ALTER TABLE "KnowledgeDocument" ADD COLUMN "sourceRef" TEXT;
ALTER TABLE "KnowledgeDocument" ADD COLUMN "sourceTab" TEXT;
ALTER TABLE "KnowledgeDocument" ADD COLUMN "headerRow" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "KnowledgeDocument" ADD COLUMN "rowCount" INTEGER;
ALTER TABLE "KnowledgeDocument" ADD COLUMN "autoSync" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "KnowledgeDocument" ADD COLUMN "lastSyncedAt" TIMESTAMP(3);
