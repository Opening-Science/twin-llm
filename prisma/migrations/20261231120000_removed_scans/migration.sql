-- The scans a person deleted here while the scanner may still list them. The
-- Body twin fetches new scanner scans by itself; without this a deleted one
-- would come back the next time the page opens. Scan numbers only.
ALTER TABLE "vitronic_subjects" ADD COLUMN "removedViatarIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
