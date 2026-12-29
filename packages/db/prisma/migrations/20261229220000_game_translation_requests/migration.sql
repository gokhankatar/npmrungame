-- CreateTable
CREATE TABLE "game_translation_requests" (
    "slug" TEXT NOT NULL,
    "user_id" VARCHAR(128) NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),

    CONSTRAINT "game_translation_requests_pkey" PRIMARY KEY ("slug","user_id")
);

-- CreateIndex
CREATE INDEX "game_translation_requests_status_created_at_idx" ON "game_translation_requests"("status", "created_at");

-- AddForeignKey
ALTER TABLE "game_translation_requests" ADD CONSTRAINT "game_translation_requests_slug_fkey" FOREIGN KEY ("slug") REFERENCES "game_translations"("slug") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_translation_requests" ADD CONSTRAINT "game_translation_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
