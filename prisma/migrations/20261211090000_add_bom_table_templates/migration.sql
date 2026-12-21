-- BOM Portal: table templates. Additive only: one new enum and one new table.
CREATE TYPE "BomTemplateStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

CREATE TABLE "BomTableTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" "BomTemplateStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "columns" JSONB NOT NULL,
    "levelNames" TEXT[],
    "showSubtotals" BOOLEAN NOT NULL DEFAULT true,
    "pickLowestOnly" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BomTableTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BomTableTemplate_status_updatedAt_idx" ON "BomTableTemplate"("status", "updatedAt");
