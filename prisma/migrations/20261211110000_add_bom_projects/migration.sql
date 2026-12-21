-- BOM Portal: saved projects. Additive only: one enum, one table, one nullable column.
CREATE TYPE "BomProjectStatus" AS ENUM ('DRAFT', 'FOR_APPROVAL', 'APPROVED', 'AWARDED', 'NOT_AWARDED');

CREATE TABLE "BomProject" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "BomProjectStatus" NOT NULL DEFAULT 'DRAFT',
    "form" JSONB NOT NULL,
    "nodes" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BomProject_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BomProject_status_updatedAt_idx" ON "BomProject"("status", "updatedAt");

ALTER TABLE "BomStructureTemplate" ADD COLUMN "sourceProjectId" TEXT;
CREATE UNIQUE INDEX "BomStructureTemplate_sourceProjectId_key" ON "BomStructureTemplate"("sourceProjectId");
