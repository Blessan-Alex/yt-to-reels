-- CreateTable
CREATE TABLE "TranscriptChunk" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "jobId" TEXT NOT NULL,
    "startSec" REAL NOT NULL,
    "endSec" REAL NOT NULL,
    "text" TEXT NOT NULL,
    "embeddingIndex" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TranscriptChunk_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "TranscriptChunk_jobId_startSec_idx" ON "TranscriptChunk"("jobId", "startSec");

-- CreateIndex
CREATE INDEX "TranscriptChunk_jobId_embeddingIndex_idx" ON "TranscriptChunk"("jobId", "embeddingIndex");
