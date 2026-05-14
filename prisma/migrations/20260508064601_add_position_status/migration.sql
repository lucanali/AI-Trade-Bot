-- AlterTable
ALTER TABLE "Position" ADD COLUMN     "lastMonitoredAt" TIMESTAMP(3),
ADD COLUMN     "monitoringNotes" TEXT,
ADD COLUMN     "pendingSellReason" TEXT,
ADD COLUMN     "slackMessageTs" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'open';

-- CreateIndex
CREATE INDEX "Position_status_idx" ON "Position"("status");
