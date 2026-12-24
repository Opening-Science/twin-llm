-- Apple Health readings passed on by the Mac app from the paired iPhone
-- (POST /api/app/readings): each row carries a keyed hash of its source
-- reference, so a resent day or sample replaces its row instead of adding
-- one. Additive: imported rows keep a null key, and Postgres never treats
-- two nulls as the same key. Nothing existing is rewritten.

-- AlterTable
ALTER TABLE "personal_observations" ADD COLUMN "source_index" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "personal_observations_dataset_id_source_index_key" ON "personal_observations"("dataset_id", "source_index");
