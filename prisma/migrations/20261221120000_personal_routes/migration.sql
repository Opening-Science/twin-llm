-- GPX routes for Twin Recap's "Where you moved" card: one row per recorded
-- track of a person's own GPX file, deleted with its dataset or its subject
-- (cascade). Additive: nothing existing is changed but the kind check.

-- CreateTable
CREATE TABLE "personal_routes" (
    "id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "subject_id" TEXT,
    "started_at" TIMESTAMP(3) NOT NULL,
    "ended_at" TIMESTAMP(3) NOT NULL,
    "distance_m" TEXT NOT NULL,
    "point_count" INTEGER NOT NULL,
    "points" TEXT NOT NULL,
    "source_ref" TEXT NOT NULL,

    CONSTRAINT "personal_routes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "personal_routes_dataset_id_idx" ON "personal_routes"("dataset_id");

-- CreateIndex
CREATE INDEX "personal_routes_user_id_subject_id_started_at_idx" ON "personal_routes"("user_id", "subject_id", "started_at");

-- AddForeignKey
ALTER TABLE "personal_routes" ADD CONSTRAINT "personal_routes_dataset_id_fkey" FOREIGN KEY ("dataset_id") REFERENCES "personal_datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personal_routes" ADD CONSTRAINT "personal_routes_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "vitronic_subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Allowed values, by hand: Prisma has no CHECK syntax.
ALTER TABLE "personal_datasets" DROP CONSTRAINT "personal_datasets_kind_check";
ALTER TABLE "personal_datasets" ADD CONSTRAINT "personal_datasets_kind_check" CHECK ("kind" IN ('fhir', 'lab-csv', 'table', 'apple-health', 'wearable', 'vcf', 'gpx'));
