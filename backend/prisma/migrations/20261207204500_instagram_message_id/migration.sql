-- Instagram message ids are long base64 strings. VARCHAR(128) rejected the
-- insert, so the chat opened empty and the agent never reached the reply.
ALTER TABLE "biz_messages" ALTER COLUMN "wa_message_id" TYPE TEXT;
