-- Apply after add_post_platform.sql. Preserve existing Instagram IDs and post URLs.
BEGIN;

ALTER TABLE "Account"
  ADD COLUMN IF NOT EXISTS "platform" "PostPlatform" NOT NULL DEFAULT 'instagram';
ALTER TABLE "Post"
  ADD COLUMN IF NOT EXISTS "legacyMediaAccountId" TEXT;

-- Fail atomically if an existing Instagram directory uses the reserved X prefix.
-- Never let a pre-existing account silently become the owner of another account's posts.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"Account"'::regclass AND conname = 'Account_platform_id_check') THEN
    ALTER TABLE "Account" ADD CONSTRAINT "Account_platform_id_check" CHECK (
      ("platform" = 'instagram' AND "id" NOT LIKE 'x:%') OR
      ("platform" = 'x' AND "id" ~ '^x:[a-z0-9_]+$')
    );
  END IF;
END $$;

-- The old accountId identifies the archive directory, not a verified X handle.
-- Operators with existing X posts can prepare this temporary table in the same
-- database session before running the migration. Instagram-only archives need no mapping.
CREATE TEMP TABLE IF NOT EXISTS "LegacyXPostAccount" (
  "postId" TEXT PRIMARY KEY,
  "xHandle" TEXT NOT NULL
) ON COMMIT DROP;
DO $$
BEGIN
  IF EXISTS (
    SELECT FROM "Post" p
    JOIN "Account" a ON a."id" = p."accountId"
    LEFT JOIN pg_temp."LegacyXPostAccount" m ON m."postId" = p."id"
    WHERE p."platform" = 'x' AND a."platform" = 'instagram'
      AND (m."xHandle" IS NULL OR m."xHandle" !~ '^[A-Za-z0-9_]+$')
  ) THEN
    RAISE EXCEPTION 'Cannot identify the X account for every legacy X post'
      USING HINT = 'Populate the session TEMP TABLE "LegacyXPostAccount" ("postId" text PRIMARY KEY, "xHandle" text NOT NULL) with verified X handles (without @) for each legacy X post and rerun.';
  END IF;
END $$;

-- Leave photos, highlights and indexing metadata with their original account.
INSERT INTO "Account" ("id", "platform", "createdAt", "updatedAt")
SELECT DISTINCT 'x:' || lower(m."xHandle"), 'x'::"PostPlatform", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Post" p
JOIN "Account" a ON a."id" = p."accountId"
JOIN pg_temp."LegacyXPostAccount" m ON m."postId" = p."id"
WHERE p."platform" = 'x' AND a."platform" = 'instagram'
ON CONFLICT ("id") DO NOTHING;

UPDATE "Post" p
SET "legacyMediaAccountId" = p."accountId", "accountId" = 'x:' || lower(m."xHandle")
FROM "Account" a, pg_temp."LegacyXPostAccount" m
WHERE p."accountId" = a."id" AND p."id" = m."postId"
  AND p."platform" = 'x' AND a."platform" = 'instagram';

CREATE UNIQUE INDEX IF NOT EXISTS "Account_id_platform_key" ON "Account" ("id", "platform");
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"Post"'::regclass AND conname = 'Post_accountId_platform_fkey') THEN
    ALTER TABLE "Post" ADD CONSTRAINT "Post_accountId_platform_fkey"
      FOREIGN KEY ("accountId", "platform") REFERENCES "Account" ("id", "platform")
      ON UPDATE CASCADE ON DELETE CASCADE;
  END IF;
END $$;
ALTER TABLE "Post" DROP CONSTRAINT IF EXISTS "Post_accountId_fkey";

COMMIT;
