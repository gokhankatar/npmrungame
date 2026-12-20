-- CreateEnum
CREATE TYPE "quiz_question_status" AS ENUM ('pending', 'approved', 'rejected');

-- CreateTable
CREATE TABLE "quiz_games" (
    "app_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "header" TEXT NOT NULL,
    "generated_at" TIMESTAMPTZ(3),
    "last_error" TEXT NOT NULL DEFAULT '',
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "deleted" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "quiz_games_pkey" PRIMARY KEY ("app_id")
);

-- CreateTable
CREATE TABLE "quiz_questions" (
    "app_id" INTEGER NOT NULL,
    "id" VARCHAR(64) NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "options" TEXT[],
    "answer" SMALLINT NOT NULL,
    "level" SMALLINT NOT NULL,
    "source_title" TEXT NOT NULL,
    "source_url" TEXT NOT NULL,
    "quote" TEXT NOT NULL,
    "status" "quiz_question_status" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quiz_questions_pkey" PRIMARY KEY ("app_id","id")
);

-- CreateTable
CREATE TABLE "quiz_attempts" (
    "id" VARCHAR(200) NOT NULL,
    "user_id" VARCHAR(128) NOT NULL,
    "app_id" INTEGER NOT NULL,
    "week" INTEGER NOT NULL,
    "level" SMALLINT NOT NULL,
    "question_ids" TEXT[],
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "finished_at" TIMESTAMPTZ(3),
    "points" INTEGER,
    "correct" SMALLINT,
    "marks" BOOLEAN[],
    "sources" JSONB,

    CONSTRAINT "quiz_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_players" (
    "user_id" VARCHAR(128) NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "played" INTEGER NOT NULL DEFAULT 0,
    "perfect" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quiz_players_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "quiz_progress" (
    "user_id" VARCHAR(128) NOT NULL,
    "app_id" INTEGER NOT NULL,
    "week" INTEGER NOT NULL,
    "level" SMALLINT NOT NULL,
    "done" BOOLEAN NOT NULL,
    "points" INTEGER NOT NULL,
    "correct" SMALLINT NOT NULL,

    CONSTRAINT "quiz_progress_pkey" PRIMARY KEY ("user_id","app_id")
);

-- CreateTable
CREATE TABLE "quiz_seen" (
    "user_id" VARCHAR(128) NOT NULL,
    "app_id" INTEGER NOT NULL,
    "question_id" VARCHAR(64) NOT NULL,

    CONSTRAINT "quiz_seen_pkey" PRIMARY KEY ("user_id","app_id","question_id")
);

-- CreateIndex
CREATE INDEX "quiz_questions_app_id_status_level_idx" ON "quiz_questions"("app_id", "status", "level");

-- CreateIndex
CREATE INDEX "quiz_attempts_finished_at_idx" ON "quiz_attempts"("finished_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "quiz_attempts_user_id_app_id_week_level_key" ON "quiz_attempts"("user_id", "app_id", "week", "level");

-- AddForeignKey
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "quiz_games"("app_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "quiz_games"("app_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_players" ADD CONSTRAINT "quiz_players_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_progress" ADD CONSTRAINT "quiz_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_progress" ADD CONSTRAINT "quiz_progress_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "quiz_games"("app_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_seen" ADD CONSTRAINT "quiz_seen_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
