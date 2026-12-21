CREATE TYPE "BomStructureStatus" AS ENUM ('DRAFT', 'FOR_APPROVAL', 'APPROVED');

-- Templates that already exist stay usable; new ones start as drafts.
ALTER TABLE "BomStructureTemplate" ADD COLUMN "status" "BomStructureStatus" NOT NULL DEFAULT 'APPROVED';
ALTER TABLE "BomStructureTemplate" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
ALTER TABLE "BomStructureTemplate" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- An approval now belongs to a BOM or to a template.
ALTER TABLE "BomApproval" ALTER COLUMN "projectId" DROP NOT NULL;
ALTER TABLE "BomApproval" ADD COLUMN "templateId" TEXT;
ALTER TABLE "BomApproval" ADD CONSTRAINT "BomApproval_one_subject" CHECK (("projectId" IS NULL) <> ("templateId" IS NULL));
ALTER TABLE "BomApproval" ADD CONSTRAINT "BomApproval_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "BomStructureTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "BomApproval_templateId_round_idx" ON "BomApproval"("templateId", "round");
