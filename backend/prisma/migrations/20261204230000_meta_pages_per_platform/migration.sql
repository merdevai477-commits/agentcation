ALTER TABLE "meta_pages" ADD COLUMN "platform" VARCHAR(16) NOT NULL DEFAULT 'messenger';
ALTER TABLE "meta_pages" ALTER COLUMN "platform" DROP DEFAULT;

DROP INDEX IF EXISTS "meta_pages_user_id_key";
DROP INDEX IF EXISTS "meta_pages_organization_id_key";

CREATE UNIQUE INDEX "meta_pages_organization_id_platform_key" ON "meta_pages"("organization_id", "platform");
CREATE INDEX "meta_pages_user_id_idx" ON "meta_pages"("user_id");
