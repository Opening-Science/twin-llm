-- How many images a question carried (chat images). Only the count is kept:
-- image bytes are never written to the database.
ALTER TABLE "exchanges" ADD COLUMN "image_count" INTEGER;
