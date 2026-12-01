BEGIN;

DO $$
BEGIN
  CREATE TYPE "PostPlatform" AS ENUM ('instagram', 'x');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Post"
  ADD COLUMN IF NOT EXISTS "platform" "PostPlatform" NOT NULL DEFAULT 'instagram';

COMMIT;
