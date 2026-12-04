CREATE TABLE "meta_pages" (
    "id" UUID NOT NULL,
    "user_id" VARCHAR(255) NOT NULL,
    "organization_id" UUID NOT NULL,
    "page_id" VARCHAR(64) NOT NULL,
    "page_name" VARCHAR(255) NOT NULL,
    "instagram_id" VARCHAR(64),
    "instagram_username" VARCHAR(64),
    "token_cipher" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "meta_pages_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "meta_pages_user_id_key" ON "meta_pages"("user_id");
CREATE UNIQUE INDEX "meta_pages_organization_id_key" ON "meta_pages"("organization_id");
CREATE INDEX "meta_pages_page_id_idx" ON "meta_pages"("page_id");
CREATE INDEX "meta_pages_instagram_id_idx" ON "meta_pages"("instagram_id");

ALTER TABLE "meta_pages" ADD CONSTRAINT "meta_pages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "meta_pages" ADD CONSTRAINT "meta_pages_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
