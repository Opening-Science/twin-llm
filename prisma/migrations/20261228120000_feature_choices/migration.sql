-- Feature switches a user changed, as `<id>:on` or `<id>:off`; empty by default.
ALTER TABLE "onboarding_profiles" ADD COLUMN "featureChoices" TEXT[] DEFAULT ARRAY[]::TEXT[];
