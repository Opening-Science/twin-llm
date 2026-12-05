-- Crypto-shredding of audit digests: rows about a subject, the person's own
-- data or an imported dataset digest their args and result with HMAC-SHA256
-- under a key of their own, and deleting what the key belongs to deletes the
-- key (docs/privacy-design.md 2.8). Existing rows keep "sha256".

-- AlterTable
ALTER TABLE "audit_events" ADD COLUMN "digest_scheme" TEXT NOT NULL DEFAULT 'sha256';

-- CreateTable
CREATE TABLE "audit_subject_keys" (
    "subject_ref" TEXT NOT NULL,
    "key" BYTEA NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_subject_keys_pkey" PRIMARY KEY ("subject_ref")
);

-- Deleting the row a key belongs to, by any path (a user's cascade, a dataset
-- delete, a cohort delete, plain SQL), destroys the key in the same
-- transaction. Arguments: the column that holds the ref, and the ref's prefix
-- (`packages/audit/subject-keys.ts`).
CREATE FUNCTION "audit_shred_subject_key"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "audit_subject_keys"
  WHERE "subject_ref" = TG_ARGV[1] || (to_jsonb(OLD) ->> TG_ARGV[0]);
  RETURN OLD;
END;
$$;

CREATE TRIGGER "audit_shred_subject_key" AFTER DELETE ON "vitronic_subjects"
FOR EACH ROW EXECUTE FUNCTION "audit_shred_subject_key"('id', '');

CREATE TRIGGER "audit_shred_subject_key" AFTER DELETE ON "subjects"
FOR EACH ROW EXECUTE FUNCTION "audit_shred_subject_key"('subject_ref', '');

CREATE TRIGGER "audit_shred_subject_key" AFTER DELETE ON "users"
FOR EACH ROW EXECUTE FUNCTION "audit_shred_subject_key"('clerkId', 'owner:');

CREATE TRIGGER "audit_shred_subject_key" AFTER DELETE ON "personal_datasets"
FOR EACH ROW EXECUTE FUNCTION "audit_shred_subject_key"('id', 'dataset:');
