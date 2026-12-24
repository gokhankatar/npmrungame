-- CreateTable
CREATE TABLE "guides" (
    "app_id" INTEGER NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "name" TEXT NOT NULL,
    "header" TEXT NOT NULL DEFAULT '',
    "status" VARCHAR(16) NOT NULL DEFAULT 'draft',
    "stage" VARCHAR(16) NOT NULL DEFAULT '',
    "wiki" TEXT NOT NULL DEFAULT '',
    "sections" JSONB NOT NULL DEFAULT '[]',
    "playlist" TEXT NOT NULL DEFAULT '',
    "video_runs" JSONB NOT NULL DEFAULT '[]',
    "suggestions" JSONB NOT NULL DEFAULT '[]',
    "last_error" TEXT NOT NULL DEFAULT '',
    "generated_at" TIMESTAMPTZ(3),
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "guides_pkey" PRIMARY KEY ("app_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "guides_slug_key" ON "guides"("slug");

-- CreateIndex
CREATE INDEX "guides_status_idx" ON "guides"("status");
