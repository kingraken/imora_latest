ALTER TABLE "Listing" ADD COLUMN "marketKey" TEXT;
CREATE INDEX IF NOT EXISTS "Listing_marketKey_idx" ON "Listing" ("marketKey");
