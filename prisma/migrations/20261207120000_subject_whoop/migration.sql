-- Whoop for a scan subject who is not Self, such as a partner scanned on the owner's machine.
-- Kept apart from whoop_connections so that person's readings never reach the
-- owner's chat context; deleting the subject deletes the link and its data.

-- CreateTable
CREATE TABLE "subject_whoop_connections" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "accessTokenEnc" TEXT NOT NULL,
    "refreshTokenEnc" TEXT NOT NULL,
    "accessTokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSyncAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subject_whoop_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subject_whoop_snapshots" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "fhirBundle" TEXT,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subject_whoop_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subject_whoop_connections_subjectId_key" ON "subject_whoop_connections"("subjectId");

-- CreateIndex
CREATE INDEX "subject_whoop_connections_userId_idx" ON "subject_whoop_connections"("userId");

-- CreateIndex
CREATE INDEX "subject_whoop_snapshots_subjectId_syncedAt_idx" ON "subject_whoop_snapshots"("subjectId", "syncedAt");

-- AddForeignKey
ALTER TABLE "subject_whoop_connections" ADD CONSTRAINT "subject_whoop_connections_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_whoop_connections" ADD CONSTRAINT "subject_whoop_connections_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "vitronic_subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_whoop_snapshots" ADD CONSTRAINT "subject_whoop_snapshots_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_whoop_snapshots" ADD CONSTRAINT "subject_whoop_snapshots_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "vitronic_subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

