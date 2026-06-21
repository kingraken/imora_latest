ALTER TABLE "PriceHistory" ADD COLUMN "listingId" TEXT;
CREATE INDEX IF NOT EXISTS "PriceHistory_listingId_idx" ON "PriceHistory" ("listingId");
