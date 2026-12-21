-- Tag numbers for items that are not in the Item Master yet.
CREATE SEQUENCE "BomItemTagSeq";

CREATE TABLE "BomItemRequest" (
    "id" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "internalUnitCost" DECIMAL(14,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "itemId" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BomItemRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BomItemRequest_tag_key" ON "BomItemRequest"("tag");
CREATE INDEX "BomItemRequest_status_createdAt_idx" ON "BomItemRequest"("status", "createdAt");

ALTER TABLE "BomItemRequest" ADD CONSTRAINT "BomItemRequest_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "BomProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
