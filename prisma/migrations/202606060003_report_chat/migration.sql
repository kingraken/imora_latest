-- CreateTable
CREATE TABLE "ReportChatMessage" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "userId" TEXT,
    "role" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "provider" TEXT,
    "model" TEXT,
    "grounded" BOOLEAN NOT NULL DEFAULT true,
    "metadataJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportChatMessage_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "ReportChatMessage" ADD CONSTRAINT "ReportChatMessage_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportChatMessage" ADD CONSTRAINT "ReportChatMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "ReportChatMessage_reportId_createdAt_idx" ON "ReportChatMessage"("reportId", "createdAt");
