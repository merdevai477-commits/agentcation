-- CreateTable
CREATE TABLE "dave_integrations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "provider" VARCHAR(32) NOT NULL,
    "external_id" VARCHAR(255) NOT NULL,
    "account_label" VARCHAR(255),
    "config" JSONB NOT NULL DEFAULT '{}',
    "secret_enc" TEXT,
    "status" VARCHAR(32) NOT NULL DEFAULT 'connected',
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "dave_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dave_repos" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "integration_id" UUID NOT NULL,
    "github_id" VARCHAR(64) NOT NULL,
    "full_name" VARCHAR(255) NOT NULL,
    "default_branch" VARCHAR(255) NOT NULL DEFAULT 'main',
    "is_private" BOOLEAN NOT NULL DEFAULT true,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "sentry_project" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "dave_repos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dave_incidents" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "repo_id" UUID,
    "source" VARCHAR(32) NOT NULL DEFAULT 'sentry',
    "external_id" VARCHAR(255) NOT NULL,
    "title" VARCHAR(512) NOT NULL,
    "culprit" VARCHAR(512),
    "severity" VARCHAR(16) NOT NULL DEFAULT 'medium',
    "status" VARCHAR(32) NOT NULL DEFAULT 'detected',
    "environment" VARCHAR(64),
    "sentry_project" VARCHAR(255),
    "permalink" VARCHAR(1024),
    "event_count" INTEGER NOT NULL DEFAULT 0,
    "user_count" INTEGER NOT NULL DEFAULT 0,
    "evidence" JSONB NOT NULL DEFAULT '{}',
    "root_cause" TEXT,
    "confidence" INTEGER,
    "first_seen_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "dave_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dave_steps" (
    "id" UUID NOT NULL,
    "incident_id" UUID NOT NULL,
    "kind" VARCHAR(32) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "detail" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dave_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dave_fix_proposals" (
    "id" UUID NOT NULL,
    "incident_id" UUID NOT NULL,
    "summary" TEXT NOT NULL,
    "risk" VARCHAR(16) NOT NULL DEFAULT 'medium',
    "files" JSONB NOT NULL DEFAULT '[]',
    "tests" JSONB NOT NULL DEFAULT '[]',
    "risks" JSONB NOT NULL DEFAULT '[]',
    "status" VARCHAR(32) NOT NULL DEFAULT 'proposed',
    "branch" VARCHAR(255),
    "pr_number" INTEGER,
    "pr_url" VARCHAR(1024),
    "decided_by" VARCHAR(255),
    "decided_at" TIMESTAMPTZ(6),
    "note" TEXT,
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "dave_fix_proposals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "dave_integrations_organization_id_provider_key" ON "dave_integrations"("organization_id", "provider");
CREATE UNIQUE INDEX "dave_repos_organization_id_github_id_key" ON "dave_repos"("organization_id", "github_id");
CREATE INDEX "dave_incidents_organization_id_created_at_idx" ON "dave_incidents"("organization_id", "created_at");
CREATE UNIQUE INDEX "dave_incidents_organization_id_source_external_id_key" ON "dave_incidents"("organization_id", "source", "external_id");
CREATE INDEX "dave_steps_incident_id_created_at_idx" ON "dave_steps"("incident_id", "created_at");
CREATE INDEX "dave_fix_proposals_incident_id_idx" ON "dave_fix_proposals"("incident_id");
CREATE INDEX "dave_fix_proposals_status_idx" ON "dave_fix_proposals"("status");
ALTER TABLE "dave_integrations" ADD CONSTRAINT "dave_integrations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dave_repos" ADD CONSTRAINT "dave_repos_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dave_repos" ADD CONSTRAINT "dave_repos_integration_id_fkey" FOREIGN KEY ("integration_id") REFERENCES "dave_integrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dave_incidents" ADD CONSTRAINT "dave_incidents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dave_incidents" ADD CONSTRAINT "dave_incidents_repo_id_fkey" FOREIGN KEY ("repo_id") REFERENCES "dave_repos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "dave_steps" ADD CONSTRAINT "dave_steps_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "dave_incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dave_fix_proposals" ADD CONSTRAINT "dave_fix_proposals_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "dave_incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
