ALTER TABLE "Conversation"
ADD COLUMN IF NOT EXISTS "moderationStatus" TEXT NOT NULL DEFAULT 'CLEAR',
ADD COLUMN IF NOT EXISTS "disputeStatus" TEXT NOT NULL DEFAULT 'NONE',
ADD COLUMN IF NOT EXISTS "adminIntervenedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "blockedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "moderationNote" TEXT,
ADD COLUMN IF NOT EXISTS "moderationFlagsJson" JSONB,
ADD COLUMN IF NOT EXISTS "spamScore" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "attachmentRisk" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "riskScore" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "Conversation_moderationStatus_updatedAt_idx" ON "Conversation"("moderationStatus", "updatedAt");
CREATE INDEX IF NOT EXISTS "Conversation_riskScore_updatedAt_idx" ON "Conversation"("riskScore", "updatedAt");
CREATE INDEX IF NOT EXISTS "Conversation_blockedAt_idx" ON "Conversation"("blockedAt");
