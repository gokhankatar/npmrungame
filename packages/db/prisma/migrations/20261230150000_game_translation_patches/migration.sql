-- AlterTable
ALTER TABLE "game_translation_users" ADD COLUMN     "patch_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "game_translation_patches" (
    "slug" TEXT NOT NULL,
    "file_name" VARCHAR(120) NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "data" BYTEA NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "game_translation_patches_pkey" PRIMARY KEY ("slug")
);

-- AddForeignKey
ALTER TABLE "game_translation_patches" ADD CONSTRAINT "game_translation_patches_slug_fkey" FOREIGN KEY ("slug") REFERENCES "game_translations"("slug") ON DELETE CASCADE ON UPDATE CASCADE;
