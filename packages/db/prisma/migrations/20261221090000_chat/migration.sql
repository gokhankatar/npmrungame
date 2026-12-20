-- CreateTable
CREATE TABLE "conversations" (
    "id" VARCHAR(257) NOT NULL,
    "user_a" VARCHAR(128) NOT NULL,
    "user_b" VARCHAR(128) NOT NULL,
    "last_text" VARCHAR(140) NOT NULL,
    "last_from" VARCHAR(128) NOT NULL,
    "last_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "conversation_id" VARCHAR(257) NOT NULL,
    "id" VARCHAR(64) NOT NULL,
    "from_user" VARCHAR(128) NOT NULL,
    "text" VARCHAR(1000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("conversation_id","id")
);

-- CreateTable
CREATE TABLE "chat_states" (
    "conversation_id" VARCHAR(257) NOT NULL,
    "user_id" VARCHAR(128) NOT NULL,
    "read_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "cleared_at" TIMESTAMPTZ(3),

    CONSTRAINT "chat_states_pkey" PRIMARY KEY ("conversation_id","user_id")
);

-- CreateIndex
CREATE INDEX "conversations_user_a_idx" ON "conversations"("user_a");

-- CreateIndex
CREATE INDEX "conversations_user_b_idx" ON "conversations"("user_b");

-- CreateIndex
CREATE INDEX "chat_messages_conversation_id_created_at_idx" ON "chat_messages"("conversation_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_states" ADD CONSTRAINT "chat_states_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

