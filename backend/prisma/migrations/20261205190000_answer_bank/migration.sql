CREATE TABLE "answer_entries" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "intent" VARCHAR(32) NOT NULL,
    "key" VARCHAR(160) NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'pending',
    "hits" INTEGER NOT NULL DEFAULT 0,
    "variants" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "answer_entries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "answer_entries_organization_id_key_key" ON "answer_entries"("organization_id", "key");
CREATE INDEX "answer_entries_organization_id_status_idx" ON "answer_entries"("organization_id", "status");

ALTER TABLE "answer_entries" ADD CONSTRAINT "answer_entries_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
