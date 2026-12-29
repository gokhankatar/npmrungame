-- CreateTable
CREATE TABLE "game_translations" (
    "slug" VARCHAR(120) NOT NULL,
    "name" TEXT NOT NULL,
    "processes" TEXT[],
    "published" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "game_translations_pkey" PRIMARY KEY ("slug")
);

-- CreateTable
CREATE TABLE "game_translation_lines" (
    "slug" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "en" TEXT NOT NULL,
    "tr" TEXT NOT NULL,

    CONSTRAINT "game_translation_lines_pkey" PRIMARY KEY ("slug","key")
);

-- CreateTable
CREATE TABLE "game_translation_users" (
    "slug" TEXT NOT NULL,
    "user_id" VARCHAR(128) NOT NULL,
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "minutes" INTEGER NOT NULL DEFAULT 0,
    "last_used_at" TIMESTAMPTZ(3),

    CONSTRAINT "game_translation_users_pkey" PRIMARY KEY ("slug","user_id")
);

-- CreateIndex
CREATE INDEX "game_translation_users_user_id_idx" ON "game_translation_users"("user_id");

-- AddForeignKey
ALTER TABLE "game_translation_lines" ADD CONSTRAINT "game_translation_lines_slug_fkey" FOREIGN KEY ("slug") REFERENCES "game_translations"("slug") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_translation_users" ADD CONSTRAINT "game_translation_users_slug_fkey" FOREIGN KEY ("slug") REFERENCES "game_translations"("slug") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_translation_users" ADD CONSTRAINT "game_translation_users_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
