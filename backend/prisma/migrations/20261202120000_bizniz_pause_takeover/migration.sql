-- AlterTable
ALTER TABLE "whatsapp_sessions" ADD COLUMN IF NOT EXISTS "auto_reply_paused" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "biz_conversations" ADD COLUMN IF NOT EXISTS "ai_paused" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "biz_conversations" ADD COLUMN IF NOT EXISTS "human_until" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "biz_messages" ADD COLUMN IF NOT EXISTS "is_fallback" BOOLEAN NOT NULL DEFAULT false;
