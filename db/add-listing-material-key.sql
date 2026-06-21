ALTER TABLE "Listing" ADD COLUMN "materialKey" TEXT;
CREATE INDEX IF NOT EXISTS "Listing_materialKey_idx" ON "Listing" ("materialKey");
