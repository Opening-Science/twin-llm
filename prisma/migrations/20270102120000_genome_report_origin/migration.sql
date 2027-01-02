-- Whose DNA a person's genome report was made from: their own, a test genome,
-- or not known. Only "own" ever counts as the person's own, in the chat and
-- on the twin page, so a test genome on the Ark is never read as theirs.
-- Existing reports become "unknown" until the person says which.

ALTER TABLE "genome_reports" ADD COLUMN "origin" TEXT NOT NULL DEFAULT 'unknown';

ALTER TABLE "genome_reports"
  ADD CONSTRAINT "genome_reports_origin" CHECK ("origin" IN ('own', 'test', 'unknown'));
