-- CreateTable
CREATE TABLE "forum_topics" (
    "id" SERIAL NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "title" VARCHAR(140) NOT NULL,
    "body" TEXT NOT NULL,
    "game_id" INTEGER,
    "game_name" VARCHAR(200),
    "game_cover" VARCHAR(300),
    "author_id" VARCHAR(128),
    "status" VARCHAR(16) NOT NULL DEFAULT 'open',
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "reply_count" INTEGER NOT NULL DEFAULT 0,
    "like_count" INTEGER NOT NULL DEFAULT 0,
    "last_post_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "edited_at" TIMESTAMPTZ(3),

    CONSTRAINT "forum_topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forum_replies" (
    "id" SERIAL NOT NULL,
    "topic_id" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "author_id" VARCHAR(128),
    "status" VARCHAR(16) NOT NULL DEFAULT 'open',
    "like_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "edited_at" TIMESTAMPTZ(3),

    CONSTRAINT "forum_replies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forum_likes" (
    "id" SERIAL NOT NULL,
    "user_id" VARCHAR(128) NOT NULL,
    "topic_id" INTEGER,
    "reply_id" INTEGER,

    CONSTRAINT "forum_likes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forum_reports" (
    "id" SERIAL NOT NULL,
    "user_id" VARCHAR(128) NOT NULL,
    "topic_id" INTEGER,
    "reply_id" INTEGER,
    "reason" VARCHAR(300) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "forum_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "forum_topics_status_last_post_at_idx" ON "forum_topics"("status", "last_post_at" DESC);

-- CreateIndex
CREATE INDEX "forum_topics_game_id_idx" ON "forum_topics"("game_id");

-- CreateIndex
CREATE INDEX "forum_topics_author_id_created_at_idx" ON "forum_topics"("author_id", "created_at");

-- CreateIndex
CREATE INDEX "forum_replies_topic_id_status_id_idx" ON "forum_replies"("topic_id", "status", "id");

-- CreateIndex
CREATE INDEX "forum_replies_author_id_created_at_idx" ON "forum_replies"("author_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "forum_likes_user_id_topic_id_key" ON "forum_likes"("user_id", "topic_id");

-- CreateIndex
CREATE UNIQUE INDEX "forum_likes_user_id_reply_id_key" ON "forum_likes"("user_id", "reply_id");

-- CreateIndex
CREATE INDEX "forum_reports_closed_at_created_at_idx" ON "forum_reports"("closed_at", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "forum_reports_user_id_topic_id_key" ON "forum_reports"("user_id", "topic_id");

-- CreateIndex
CREATE UNIQUE INDEX "forum_reports_user_id_reply_id_key" ON "forum_reports"("user_id", "reply_id");

-- AddForeignKey
ALTER TABLE "forum_topics" ADD CONSTRAINT "forum_topics_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_replies" ADD CONSTRAINT "forum_replies_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "forum_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_replies" ADD CONSTRAINT "forum_replies_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_likes" ADD CONSTRAINT "forum_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_likes" ADD CONSTRAINT "forum_likes_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "forum_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_likes" ADD CONSTRAINT "forum_likes_reply_id_fkey" FOREIGN KEY ("reply_id") REFERENCES "forum_replies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_reports" ADD CONSTRAINT "forum_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_reports" ADD CONSTRAINT "forum_reports_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "forum_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_reports" ADD CONSTRAINT "forum_reports_reply_id_fkey" FOREIGN KEY ("reply_id") REFERENCES "forum_replies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

