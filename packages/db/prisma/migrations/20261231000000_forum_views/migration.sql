-- AlterTable
ALTER TABLE "forum_topics" ADD COLUMN     "game_art" VARCHAR(300),
ADD COLUMN     "view_count" INTEGER NOT NULL DEFAULT 0;
