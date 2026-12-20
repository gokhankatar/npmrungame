-- CreateEnum
CREATE TYPE "game_list" AS ENUM ('current_games', 'completed_games', 'target_2026_games', 'upcoming_games', 'to_play_games');

-- CreateTable
CREATE TABLE "list_items" (
    "user_id" VARCHAR(128) NOT NULL,
    "list" "game_list" NOT NULL,
    "id" VARCHAR(200) NOT NULL,
    "game" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3),

    CONSTRAINT "list_items_pkey" PRIMARY KEY ("user_id","list","id")
);

-- AddForeignKey
ALTER TABLE "list_items" ADD CONSTRAINT "list_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

