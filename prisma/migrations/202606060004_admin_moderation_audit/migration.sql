ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS "sellerVerificationStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
ADD COLUMN IF NOT EXISTS "sellerVerificationNote" TEXT,
ADD COLUMN IF NOT EXISTS "sellerVerifiedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "ModerationAudit" (
  "id" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "adminId" TEXT,
  "action" TEXT NOT NULL,
  "reason" TEXT,
  "metadataJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ModerationAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ModerationAudit_listingId_createdAt_idx" ON "ModerationAudit"("listingId", "createdAt");
CREATE INDEX IF NOT EXISTS "ModerationAudit_adminId_createdAt_idx" ON "ModerationAudit"("adminId", "createdAt");

ALTER TABLE "ModerationAudit"
ADD CONSTRAINT "ModerationAudit_listingId_fkey"
FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ModerationAudit"
ADD CONSTRAINT "ModerationAudit_adminId_fkey"
FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
