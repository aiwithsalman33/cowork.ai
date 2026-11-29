-- Features v2 Phase 3: products from Google Sheets (additive)
CREATE TYPE "ProductSourceKind" AS ENUM ('GOOGLE_SHEET', 'PUBLIC_CSV');
CREATE TYPE "ProductSourceStatus" AS ENUM ('PENDING', 'SYNCING', 'READY', 'FAILED');

CREATE TABLE "ProductSource" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "ProductSourceKind" NOT NULL,
    "spreadsheetId" TEXT,
    "tab" TEXT,
    "csvUrl" TEXT,
    "headerRow" INTEGER NOT NULL DEFAULT 1,
    "columnMap" JSONB NOT NULL,
    "status" "ProductSourceStatus" NOT NULL DEFAULT 'PENDING',
    "lastSyncedAt" TIMESTAMP(3),
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "autoSync" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProductSource_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProductSource_userId_idx" ON "ProductSource"("userId");
ALTER TABLE "ProductSource" ADD CONSTRAINT "ProductSource_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ProductItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "rowIndex" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(12,2),
    "currency" TEXT,
    "sku" TEXT,
    "stock" INTEGER,
    "category" TEXT,
    "description" TEXT,
    "imageUrl" TEXT,
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProductItem_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProductItem_userId_idx" ON "ProductItem"("userId");
CREATE INDEX "ProductItem_sourceId_rowIndex_idx" ON "ProductItem"("sourceId", "rowIndex");
ALTER TABLE "ProductItem" ADD CONSTRAINT "ProductItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductItem" ADD CONSTRAINT "ProductItem_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "ProductSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductItem" ADD COLUMN "tsv" tsvector
  GENERATED ALWAYS AS (to_tsvector('simple',
    coalesce("name", '') || ' ' || coalesce("sku", '') || ' ' || coalesce("category", '') || ' ' || coalesce("description", ''))) STORED;
CREATE INDEX "ProductItem_tsv_idx" ON "ProductItem" USING GIN ("tsv");
